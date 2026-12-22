//! Optional WGSL renderer. One bounded worker per visible window. The UI never waits for GPU readback.
#[cfg(test)]
use crate::Appearance;
use crate::{PanelStyle, Shape};
use dex_panels::{Projection, Rect};
use gpui::{AnyElement, ObjectFit, RenderImage, img, prelude::*};
use image::{Frame, RgbaImage};
use std::sync::{
    Arc,
    mpsc::{Receiver, SyncSender, TryRecvError, sync_channel},
};
use wgpu::{Buffer, BufferUsages as Usage};

/// Provide trusted WGSL defining `fn color(uv:vec2f,time:f32)->vec3f` in the 0..1 colour space.
#[derive(Clone, PartialEq, Eq)]
pub struct Shader(Arc<str>);
impl Shader {
    pub fn new(source: impl Into<Arc<str>>) -> Self {
        Self(source.into())
    }
    pub fn aurora() -> Self {
        Self::new(include_str!("aurora.wgsl"))
    }
}
const WIDTH: u32 = 512;
const HEIGHT: u32 = 288;
const BYTES: u64 = (WIDTH * HEIGHT * 4) as u64;
const PARAMS: usize = 256 * 1024;
type Picture = Arc<RenderImage>;
pub(super) struct Worker {
    shader: Shader,
    input: SyncSender<Vec<u8>>,
    output: Receiver<Picture>,
    current: Option<Picture>,
    pending: bool,
    next_request: Option<(u8, f32)>,
    failed: bool,
}
impl Worker {
    pub fn new(program: &Shader) -> Self {
        let shader = program.clone();
        let (input, rx) = sync_channel::<Vec<u8>>(1);
        let (tx, output) = sync_channel(1);
        let source = program.0.clone();
        let failed = std::thread::Builder::new()
            .name("dex-backdrop".into())
            .spawn(move || {
                let Some(gpu) = Gpu::open(&source) else {
                    return;
                };
                while let Ok(params) = rx.recv() {
                    let Some(frame) = gpu.draw(&params) else {
                        break;
                    };
                    if tx.send(frame).is_err() {
                        break;
                    }
                }
            })
            .is_err();
        Self {
            shader,
            input,
            output,
            current: None,
            pending: false,
            next_request: None,
            failed,
        }
    }
    pub fn matches(&self, s: &Shader) -> bool {
        &self.shader == s
    }
    pub fn failed(&self) -> bool {
        self.failed
    }
    pub fn frame(
        &mut self,
        scene: &Projection,
        bounds: Rect,
        resolve: impl Fn(&dex_panels::Group) -> PanelStyle,
        time: f32,
        fps: u8,
    ) -> Option<AnyElement> {
        match self.output.try_recv() {
            Ok(frame) => {
                self.current = Some(frame);
                self.pending = false
            }
            Err(TryRecvError::Disconnected) => {
                self.failed = true;
                return None;
            }
            Err(TryRecvError::Empty) => {}
        }
        // Events such as mouse moves can repaint the host much faster than the backdrop.
        let interval = 1. / f32::from(fps.clamp(1, 60));
        let due = self
            .next_request
            .filter(|(rate, _)| *rate == fps)
            .map_or(time, |(_, due)| due);
        if time + 0.0005 >= due
            && !self.pending
            && !self.failed
            && self
                .input
                .try_send(params(scene, bounds, resolve, time))
                .is_ok()
        {
            self.pending = true;
            self.next_request = Some((
                fps,
                if due + interval > time {
                    due + interval
                } else {
                    time + interval
                },
            ));
        }
        self.current.clone().map(|pixels| {
            img(pixels)
                .size_full()
                .object_fit(ObjectFit::Fill)
                .into_any_element()
        })
    }
}
fn params(
    scene: &Projection,
    bounds: Rect,
    resolve: impl Fn(&dex_panels::Group) -> PanelStyle,
    time: f32,
) -> Vec<u8> {
    let mut vectors = vec![[time, bounds.w as f32, bounds.h as f32, 0.]];
    for g in scene.groups.iter().rev() {
        let s = resolve(g);
        let m = s.material;
        if !m.frosted() {
            continue;
        }
        let (w, h) = (g.rect.w as f32, g.rect.h as f32);
        let polygon = if matches!(s.shape, Shape::Square | Shape::Theme) {
            Vec::new()
        } else {
            s.shape.outline(w, h)
        };
        if (vectors.len() + 2 + polygon.len()) * 16 > PARAMS {
            break;
        }
        vectors[0][3] += 1.;
        vectors.push([g.rect.x as f32, g.rect.y as f32, w, h]);
        vectors.push([
            m.blur_radius(),
            m.saturation_factor(),
            polygon.len() as f32,
            s.shape.corner_extent(w, h),
        ]);
        vectors.extend(polygon.into_iter().map(|(x, y)| [x, y, 0., 0.]));
    }
    vectors
        .into_iter()
        .flatten()
        .flat_map(f32::to_le_bytes)
        .collect()
}

struct Gpu {
    device: wgpu::Device,
    queue: wgpu::Queue,
    pipeline: wgpu::ComputePipeline,
    group: wgpu::BindGroup,
    params: Buffer,
    pixels: Buffer,
    readback: Buffer,
}
impl Gpu {
    fn open(source: &str) -> Option<Self> {
        let instance = wgpu::Instance::new(wgpu::InstanceDescriptor::new_without_display_handle());
        let adapter = pollster::block_on(instance.request_adapter(&wgpu::RequestAdapterOptions {
            power_preference: wgpu::PowerPreference::LowPower,
            ..Default::default()
        }))
        .ok()?;
        let (device, queue) =
            pollster::block_on(adapter.request_device(&wgpu::DeviceDescriptor::default())).ok()?;
        let errors = device.push_error_scope(wgpu::ErrorFilter::Validation);
        let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("Dex background"),
            source: wgpu::ShaderSource::Wgsl(
                format!("{source}\n{}", include_str!("backdrop.wgsl")).into(),
            ),
        });
        let pipeline = device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
            label: None,
            layout: None,
            module: &module,
            entry_point: Some("main"),
            compilation_options: Default::default(),
            cache: None,
        });
        if let Some(error) = pollster::block_on(errors.pop()) {
            eprintln!("Dex background: {error}");
            return None;
        }
        let buffer = |usage, size| {
            device.create_buffer(&wgpu::BufferDescriptor {
                label: None,
                size,
                usage,
                mapped_at_creation: false,
            })
        };
        let params = buffer(Usage::STORAGE | Usage::COPY_DST, PARAMS as u64);
        let pixels = buffer(Usage::STORAGE | Usage::COPY_SRC, BYTES);
        let readback = buffer(Usage::COPY_DST | Usage::MAP_READ, BYTES);
        let group = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: None,
            layout: &pipeline.get_bind_group_layout(0),
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: params.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: pixels.as_entire_binding(),
                },
            ],
        });
        Some(Self {
            device,
            queue,
            pipeline,
            group,
            params,
            pixels,
            readback,
        })
    }
    fn draw(&self, params: &[u8]) -> Option<Picture> {
        self.queue.write_buffer(&self.params, 0, params);
        let mut encoder = self.device.create_command_encoder(&Default::default());
        {
            let mut pass = encoder.begin_compute_pass(&Default::default());
            pass.set_pipeline(&self.pipeline);
            pass.set_bind_group(0, &self.group, &[]);
            pass.dispatch_workgroups(WIDTH / 8, HEIGHT / 8, 1);
        }
        encoder.copy_buffer_to_buffer(&self.pixels, 0, &self.readback, 0, BYTES);
        self.queue.submit([encoder.finish()]);
        let slice = self.readback.slice(..);
        let (tx, rx) = sync_channel(1);
        slice.map_async(wgpu::MapMode::Read, move |r| {
            let _ = tx.send(r);
        });
        self.device.poll(wgpu::PollType::wait_indefinitely()).ok()?;
        rx.recv().ok()?.ok()?;
        let pixels = slice.get_mapped_range().ok()?.to_vec();
        self.readback.unmap();
        let frame = Frame::new(RgbaImage::from_raw(WIDTH, HEIGHT, pixels)?);
        Some(Arc::new(RenderImage::new(vec![frame])))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn frequent_repaints_respect_the_frame_rate_and_never_queue_a_second_frame() {
        let (input, requests) = sync_channel(1);
        let (responses, output) = sync_channel(1);
        let mut worker = Worker {
            shader: Shader::aurora(),
            input,
            output,
            current: None,
            pending: false,
            next_request: None,
            failed: false,
        };
        let scene = Projection {
            compact: false,
            groups: vec![],
            dividers: vec![],
        };
        let a = Appearance::default();
        let mut frame = |time| {
            worker.frame(
                &scene,
                Rect::default(),
                |g| a.resolve(g, &g.active),
                time,
                20,
            )
        };
        assert!(frame(0.).is_none());
        assert!(requests.try_recv().is_ok());
        let reply = || {
            responses
                .send(Arc::new(RenderImage::new(vec![Frame::new(
                    RgbaImage::new(1, 1),
                )])))
                .unwrap()
        };
        reply();
        assert!(frame(0.01).is_some());
        assert!(requests.try_recv().is_err());
        assert!(frame(0.06).is_some());
        assert!(requests.try_recv().is_ok());
        assert!(frame(0.12).is_some());
        assert!(requests.try_recv().is_err());
        reply();
        assert!(frame(0.13).is_some());
        assert!(requests.try_recv().is_ok());
    }

    #[test]
    #[ignore = "requires a GPU adapter"]
    fn shader_produces_changing_frames_and_applies_blur() {
        let gpu = Gpu::open(&Shader::aurora().0).expect("WGSL background");
        let draw = |t: f32, blur: f32| {
            let params = [t, 1024., 576., 1., 0., 0., 1024., 576., blur, 1., 0., 0.]
                .into_iter()
                .flat_map(f32::to_le_bytes)
                .collect::<Vec<_>>();
            gpu.draw(&params).unwrap()
        };
        let a = draw(0., 0.);
        let b = draw(1., 0.);
        let c = draw(1., 24.);
        assert!(a.as_bytes(0).unwrap() != b.as_bytes(0).unwrap());
        assert!(c.as_bytes(0).unwrap() != b.as_bytes(0).unwrap());
    }
}

#[cfg(test)]
mod bench;
