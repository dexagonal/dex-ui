#!/usr/bin/env bash
# Run inside CI's private Xvfb display. GPUI 0.3 has no X11 render_to_image.
set -euo pipefail
export XDG_RUNTIME_DIR LIBGL_ALWAYS_SOFTWARE=1
XDG_RUNTIME_DIR="$(mktemp -d)"
unset WAYLAND_DISPLAY
export VK_DRIVER_FILES
VK_DRIVER_FILES="$(find /usr/share/vulkan/icd.d -name 'lvp_icd*.json' -print -quit)"
test -f "$VK_DRIVER_FILES"

# Check the actual release in its own empty profile before driving the smoke build.
tar -C "$XDG_RUNTIME_DIR" -xzf dist/app/dex-showcase.tar.gz
HOME="$XDG_RUNTIME_DIR" "$XDG_RUNTIME_DIR/dex-showcase" &
app=$!
trap 'kill "$app" 2>/dev/null || true' EXIT
window="$(timeout 60 xdotool search --sync --onlyvisible --name 'Dex Panels.*Signal lab' | head -1)"
xdotool windowfocus --sync "$window"
for attempt in {1..30}; do
  import -silent -window "$window" "$DEX_SMOKE/Desktop.png"
  colors="$(identify -format '%k' "$DEX_SMOKE/Desktop.png")"
  if (( colors > 64 )); then break; fi
  sleep 0.5
done
(( colors > 64 )) || { echo "The release window stayed blank"; exit 1; }
xdotool key ctrl+w
wait "$app"
trap - EXIT
target/release/dex-showcase
