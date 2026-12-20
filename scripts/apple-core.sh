#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
dest=apple/Artifacts/DexPanelsCore.xcframework
target_dir="${CARGO_TARGET_DIR:-target}"
mkdir -p apple/Artifacts
for platform in aarch64-apple-ios-sim aarch64-apple-ios; do
  cargo build --locked --profile mobile --target "$platform" -p dex-panels-mobile
done
# Only replace this package's generated distribution.
if [ -d "$dest" ]; then rm -rf "$dest"; fi
xcodebuild -create-xcframework \
  -library "$target_dir/aarch64-apple-ios-sim/mobile/libdex_panels_mobile.a" -headers apple/include \
  -library "$target_dir/aarch64-apple-ios/mobile/libdex_panels_mobile.a" -headers apple/include \
  -output "$PWD/$dest"
