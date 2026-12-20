#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
target_dir="${CARGO_TARGET_DIR:-target}"
ndk="${ANDROID_NDK_HOME:-${ANDROID_HOME:?Set ANDROID_HOME}/ndk/27.3.13750724}"
case "$(uname)" in
  Darwin) host=darwin-x86_64 ;;
  Linux) host=linux-x86_64 ;;
  *) echo "Use a macOS or Linux build host" >&2; exit 1 ;;
esac
for arch in aarch64 x86_64; do
  if [ "$arch" = aarch64 ]; then abi=arm64-v8a; else abi=x86_64; fi
  triple="$arch-linux-android"
  key=$(echo "$triple" | tr '[:lower:]-' '[:upper:]_')
  env "CARGO_TARGET_${key}_LINKER=$ndk/toolchains/llvm/prebuilt/$host/bin/${triple}26-clang" \
    cargo rustc --locked -p dex-panels-mobile --lib --profile mobile --target "$triple" -- \
      -C link-arg=-Wl,-z,max-page-size=16384
  # The AAR must work on devices with 4 KiB and 16 KiB pages.
  "$ndk/toolchains/llvm/prebuilt/$host/bin/llvm-readelf" -lW "$target_dir/$triple/mobile/libdex_panels_mobile.so" |
    awk '$1 == "LOAD" { seen = 1; if ($NF !~ /^0x(4000|8000|10000)$/) exit 1 } END { if (!seen) exit 1 }'
  dir="android/panels/src/main/jniLibs/$abi"
  mkdir -p "$dir"
  cp "$target_dir/$triple/mobile/libdex_panels_mobile.so" "$dir/"
done
