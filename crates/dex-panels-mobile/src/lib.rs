//! Small, synchronous, stateless native boundary. Only committed commands and layout queries cross it.
use dex_panels::{Catalog, Command, Error, Layout, MAIN, Projection, Viewport};
use serde::{Deserialize, Serialize};
use std::ffi::{CStr, CString, c_char};

#[derive(Deserialize)]
struct Request {
    layout: Layout,
    catalog: Catalog,
    command: Option<Command>,
    viewport: Option<Viewport>,
    window: Option<String>,
    #[serde(default)]
    importing: bool,
}

#[derive(Serialize)]
struct Reply {
    layout: Layout,
    #[serde(skip_serializing_if = "Option::is_none")]
    projection: Option<Projection>,
}

fn evaluate(request: &[u8]) -> Result<Reply, Error> {
    if request.len() > 1_048_576 {
        return Err(Error::Invalid);
    }
    let Request {
        layout,
        catalog,
        command,
        viewport,
        window,
        importing,
    } = serde_json::from_slice(request).map_err(|_| Error::Invalid)?;
    let layout = if let Some(cmd) = command {
        layout.apply(&cmd, &catalog)?
    } else {
        if importing {
            layout.validate_import(&catalog)?
        } else {
            layout.validate(&catalog)?
        }
        layout
    };
    let projection = viewport
        .map(|v| layout.project(window.as_deref().unwrap_or(MAIN), v, &catalog))
        .transpose()?;
    Ok(Reply { layout, projection })
}

fn reply(request: &[u8]) -> String {
    std::panic::catch_unwind(|| {
        match evaluate(request) {
            Ok(reply) => serde_json::to_string(&reply),
            Err(error) => serde_json::to_string(&serde_json::json!({"error":error})),
        }
        .ok()
    })
    .ok()
    .flatten()
    .unwrap_or_else(|| r#"{"error":"invalid"}"#.into())
}

/// # Safety
/// Pass a live, NUL-terminated UTF-8 string. Release the returned buffer with dex_panels_free.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn dex_panels_call(input: *const c_char) -> *mut c_char {
    if input.is_null() {
        return std::ptr::null_mut();
    }
    let data = unsafe { CStr::from_ptr(input) }.to_bytes();
    CString::new(reply(data)).map_or(std::ptr::null_mut(), CString::into_raw)
}

/// # Safety
/// The pointer must be null or a unique unreleased result of dex_panels_call.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn dex_panels_free(output: *mut c_char) {
    if !output.is_null() {
        drop(unsafe { CString::from_raw(output) })
    }
}

#[cfg(target_os = "android")]
mod android {
    use jni::{
        JNIEnv,
        objects::{JClass, JString},
        sys::jstring,
    };

    #[unsafe(no_mangle)]
    pub extern "system" fn Java_com_dexagonal_panels_PanelsBridge_call(
        mut env: JNIEnv,
        _class: JClass,
        input: JString,
    ) -> jstring {
        let Ok(raw) = env.get_string(&input) else {
            return std::ptr::null_mut();
        };
        let raw: String = raw.into();
        let data = super::reply(raw.as_bytes());
        env.new_string(data)
            .map_or(std::ptr::null_mut(), JString::into_raw)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn native_round_trip() {
        let input=c"{\"layout\":{\"version\":1,\"focus\":\"a\",\"windows\":[{\"id\":\"main\",\"root\":{\"kind\":\"stack\",\"active\":\"a\",\"tabs\":[\"a\",\"b\"]},\"floats\":[]}]},\"catalog\":{\"a\":{},\"b\":{}},\"command\":{\"type\":\"focus\",\"id\":\"b\"},\"viewport\":{\"width\":300,\"height\":300,\"gap\":8}}";
        let result = unsafe { dex_panels_call(input.as_ptr()) };
        let call: serde_json::Value =
            serde_json::from_slice(unsafe { CStr::from_ptr(result) }.to_bytes()).unwrap();
        unsafe { dex_panels_free(result) };
        assert_eq!(call["projection"]["groups"][0]["active"], "b");
        assert_eq!(reply(b"{"), r#"{"error":"invalid"}"#);
    }
}
