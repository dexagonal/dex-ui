#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
dest="${1:-dist}"
output="$dest/Signal Lab.app"
target="${CARGO_TARGET_DIR:-target}"
cargo build --locked --release -p dex-showcase
mkdir -p "$output/Contents/MacOS" "$output/Contents/Resources" "$target/dex-brand"
xcrun swift scripts/icon.swift "$target/dex-brand/SignalLab.iconset"
iconutil -c icns "$target/dex-brand/SignalLab.iconset" -o "$output/Contents/Resources/SignalLab.icns"
cp "$target/release/dex-showcase" "$output/Contents/MacOS/SignalLab"
cat > "$output/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleDisplayName</key><string>Signal Lab</string>
  <key>CFBundleName</key><string>Signal Lab</string>
  <key>CFBundleExecutable</key><string>SignalLab</string>
  <key>CFBundleIdentifier</key><string>com.dexagonal.dexui.SignalLab</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleIconFile</key><string>SignalLab.icns</string>
  <key>CFBundleShortVersionString</key><string>0.1.0</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>NSHighResolutionCapable</key><true/>
</dict></plist>
PLIST
plutil -lint "$output/Contents/Info.plist"
codesign --force --sign - "$output"
codesign --verify --strict --verbose "$output"
echo "$output"
