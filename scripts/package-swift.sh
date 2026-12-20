#!/usr/bin/env bash
# Produce a self-contained Swift package. The consuming project needs no Rust toolchain.
set -euo pipefail
cd "$(dirname "$0")/.."
dest="${1:-dist/packages}"
mkdir -p "$dest"
temp="$(mktemp -d)"
trap 'rm -rf "$temp"' EXIT
scripts/apple-core.sh
mkdir -p "$temp/DexPanels/Artifacts"
cp LICENSE "$temp/DexPanels/"
cp -R apple/Package.swift apple/Sources apple/Tests "$temp/DexPanels/"
cp -R apple/Artifacts/DexPanelsCore.xcframework "$temp/DexPanels/Artifacts/"
ditto -c -k --norsrc --keepParent "$temp/DexPanels" "$dest/DexPanels-Swift.zip"
unzip -tq "$dest/DexPanels-Swift.zip"
