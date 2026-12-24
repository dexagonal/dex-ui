# Customising Dex Panels

Give an editor a compact header, keep its preview controls at the bottom and let users drag a tool palette only by its grip. All five renderers support these choices. The app supplies appearance settings alongside its panel catalog. Changing them preserves layout history, permissions and panel IDs.

Choose **Use Aurora panels** in Signal Lab. The Scope panel has two cut corners. Controls uses a right-hand grip. A group with multiple tabs moves its tab strip to the bottom. Switch to **Use Paper panels** for square corners and boxed tabs. **Use standard panels** restores the defaults.

In the web example, the brush button opens [Panel appearance](../examples/web/src/appearanceEditor.tsx). Edit the selected panel, switch panels to compare them or apply the changes to all panels. Background and motion controls affect the whole workspace. Style changes last until you reset, switch presets or reload. Run `npm run standalone` and open `dist/Panel appearance.html` to start with the editor open.

![Signal Lab with Aurora’s top and bottom tab bars and the Header separator switch turned off](images/appearance.jpg)

| Renderer | Where to change the example | How to apply a style |
| --- | --- | --- |
| DOM | [Scratchpad](../examples/vanilla/main.js) | Pass `appearance` to `PanelWorkspace` or call `host.setAppearance(next)` |
| React | [Signal Lab for web](../examples/web/src/appearance.tsx) | Update `appearance` and `components` on `Panels` |
| GPUI | [Signal Lab for desktop](../examples/desktop/src/appearance.rs) | Set `Options.appearance` or call `Panels::set_appearance` |
| SwiftUI | [Signal Lab for Apple](../examples/ios/SignalLab/SignalLabApp.swift) | Pass `appearance:` to `PanelWorkspace` |
| Compose | [Signal Lab for Android](../android/showcase/src/main/java/com/dexagonal/showcase/Appearance.kt) | Pass `appearance` to `PanelWorkspace` |

## How a panel gets its style

1. Set `defaults` once for the app. Share that configuration across workspaces.
2. Apply `workspace` for the current tool or screen.
3. Use `group` to change the frame for a stack, a floating panel or a particular combination of tabs.
4. Use `panels` for exceptions keyed by stable ID. A web view can also supply its own final `appearance`.

The active tab controls the frame, material, shape and header placement. Each tab can customise its own label, colours and drag behaviour. Web merges nested settings by property. Use `mergePanelStyles(base, patch)` to combine partial settings and `resolveAppearance(appearance, group, id)` to inspect the effective style. Native rules receive the style resolved so far. Mutate the fields you need in Rust and Swift, or copy the previous value in Kotlin. Keep rules cheap and deterministic. The renderer may call them again during drag hit testing.

The examples below use the `plot` and `tools` IDs from the [embedding guide](integration.md). The settings live in the renderer. The TypeScript and Rust layout engines still read and write the same layout documents.

## DOM and React

```ts
import type { Appearance } from '@dexagonal/panels-dom'
import { panelBackground, shaderBackground } from '@dexagonal/panels-dom/materials'

const appearance: Appearance = {
  defaults: {
    material: { type: 'glass', opacity: 0.72, blur: 14, saturation: 1.2 },
    shape: { type: 'continuous', size: 16 },
    border: { width: 1, color: '#b4bff488', glowColor: '#7681f480', innerGlow: 6 },
    effects: { focusGlow: 12, hoverGlow: 8, dragGlow: 18, duration: 140 },
    header: { height: 46, padding: 8, size: 13, weight: 600, separator: { visible: false } },
    tabs: { style: 'pill', padding: 10, gap: 4 }
  },
  workspace: { header: { font: 'system-ui' } },
  group: g => g.tabs.length > 1 ? { header: { position: 'bottom' } } : undefined,
  panels: {
    tools: { dragHandle: { position: 'right', source: 'handle' } },
    plot: {
      shape: { type: 'chamfer', corners: [0, 18, 0, 18] },
      header: { separator: { visible: true, thickness: 2, color: 'var(--dx-accent)' } }
    }
  },
  divider: { thickness: 3, color: '#8998ee' },
  dropIndicator: { fill: '#8896ff38', color: '#7062ec', radius: 12 },
  background: panelBackground(shaderBackground({ fps: 24 }))
}
```

Pass this object in the existing workspace options or use `host.setAppearance(appearance)`. Call `host.setAppearance()` to return to the theme. Keep the same background function when updating a slider so the canvas stays mounted across updates. `host.setTheme('dark')` still controls the colour scheme.

A DOM component receives the native element. Change its children, attach a listener or add a class. Return a cleanup function when you allocate resources. Create nodes with `element.ownerDocument` so they work in detached windows.

```ts
host.setAppearance({
  ...appearance,
  components: {
    dragHandle({ element }) {
      element.textContent = '⠿'
    },
    tab({ element, id }) {
      if (id === 'tools') element.classList.add('tools-tab')
    }
  }
})
```

React components receive the original controls as `children`. Render them to keep the default actions when adding new buttons. Keep the store and options stable. React context follows the portal into a detached window.

```tsx
import { Panels, type Components } from '@dexagonal/panels-react'

const components: Components = {
  Tab: ({ children }) => <><span aria-hidden="true">◆</span>{children}</>,
  DragHandle: () => <span aria-hidden="true">⠿</span>,
  Actions: ({ children }) => <>{children}</>
}

const workspaceView = (
  <Panels store={store} options={options} appearance={appearance} components={components}>
    {renderPanel}
  </Panels>
)
```

Use CSS for simple backgrounds such as `background: 'url(/grid.webp) center / cover'`. A callback receives an inert layer and the owning window ID. It can return a disposer. `videoBackground(url, posterCSS)` uses muted looping video. `shaderBackground({ fragment })` accepts a trusted WebGL 1 fragment with `varying vec2 uv`, `uniform float time` and `uniform vec2 resolution`. Both helpers live in the optional `@dexagonal/panels-dom/materials` entry point.

### Header separator

`header.separator` controls the line between the tab bar and the panel body. It sits below a top bar and above a bottom bar. The active tab supplies the group setting. A collapsed strip has no separator. Its preview uses the previewed panel’s setting.

| Property | Default | Effect |
| --- | --- | --- |
| `visible` | `true` | Hide the line with `false` and keep its colour and thickness for later. |
| `color` | Theme colour | Supply a CSS colour on the web, a 24-bit RGB value in GPUI or a native `Color` on mobile. |
| `thickness` | `1` | Use 0 to 16 CSS pixels, logical pixels, points or dp. Zero hides the line. |

Dex reserves space for the controls before drawing the line. A thick separator can increase the height of a short header. SwiftUI and Compose place it outside the 44-point and 48-dp touch areas.

The panel frame, active tab underline and resize dividers have separate settings. Aurora hides the separator on every platform. To try it in web Signal Lab, open **Panel appearance**, choose **Header** and turn on **Header separator**. Set the thickness and choose **Theme**, **Accent** or **Custom**. Choose **Apply to all panels** to copy the entire panel style to the workspace.

Open `/?appearance=aurora&edit=header` in the web example to start on these controls. Use `edit=frame` to start on frame settings, or `edit` to open the material editor.

### Tab strips

Dex brings the selected tab into view inside its own strip after layout, including when a React icon loads or header actions change width. The compact switcher and detached windows use the same behaviour. Users can scroll away to browse other tabs. Keep the built-in `children` for a title that truncates with an ellipsis.

Use `tabs.gap` and `tabs.padding` for spacing. Set `tabs.active` and `tabs.inactive` for label colours and `tabs.selection` for the pill or boxed fill. The hover and selection backgrounds use the same inset and leave the button size unchanged. To customise them, add these CSS properties to `defaults.tokens` or a group style.

| Property | Default |
| --- | --- |
| `--dx-tab-highlight-inset` | `4px 0` for pill and boxed tabs, `0` otherwise |
| `--dx-tab-radius` | `100px` for pill, `5px` for boxed, the button radius otherwise |
| `--dx-hover` | Theme hover colour |
| `--dx-tab-underline-inset` | `8px` on each side |
| `--dx-tab-underline-height` | `2px` |
| `--dx-tab-underline-radius` | `3px` |
| `--dx-tab-underline-color` | `var(--dx-accent)` |

Pointer selection keeps focus on the tab so arrow keys work immediately. Keyboard navigation shows the focus ring. When resizing, the grip highlights on pointer grab and grows on keyboard focus.

## GPUI

```rust
use dex_panels_gpui::{Appearance, DragSource, Grip, HeaderPosition, MaterialKind, Shape, TabStyle};
use std::rc::Rc;

fn panel_appearance() -> Appearance {
    let mut a = Appearance::default();
    a.defaults.material.kind = MaterialKind::Glass;
    a.defaults.material.opacity = Some(0.72);
    a.defaults.header.tab_style = TabStyle::Pill;
    a.defaults.header.separator.visible = false;
    a.defaults.shape = Shape::Continuous([16.; 4]);
    a.group = Some(Rc::new(|g, s| {
        if g.tabs.len() > 1 {
            s.header.position = HeaderPosition::Bottom;
        }
    }));
    a.panels.insert("tools".into(), Rc::new(|s| {
        s.header.grip = Grip::Right;
        s.header.drag = DragSource::Handle;
    }));
    a
}
```

Set `options.appearance = panel_appearance()` before opening a window. `options.appearances` adds named choices to the Layout menu. To switch styles from your own controls, update the shared entity with `board.update(cx, |b, cx| b.set_appearance(next, cx))`. The content factory receives the resolved `PanelFrame.style`.

Set `background` to a closure that returns a GPUI element. Set `fps` to request timed frames for that element. A custom background is static by default. A shader defaults to 24 frames per second and can request up to 60. Enable the optional `shaders` feature on `dex-panels-gpui` for `a.shader = Some(dex_panels_gpui::Shader::aurora())`. `Shader::new` accepts trusted WGSL defining `fn color(uv: vec2f, time: f32) -> vec3f`. Supply a static `background` as a fallback.

## SwiftUI

```swift
import DexPanels
import SwiftUI

func panelAppearance() -> PanelAppearance {
    var a = PanelAppearance()
    a.background = .aurora
    a.defaults.material = PanelMaterial(.glass, opacity: 0.72, blur: 14)
    a.defaults.header.font = .subheadline.weight(.semibold)
    a.defaults.header.tabStyle = .pill
    a.defaults.header.separator = HeaderSeparator(visible: false)
    a.defaults.shape = .continuous(16)
    a.group = { group, style in
        if group.tabs.count > 1 { style.header.position = .bottom }
    }
    a.panels["tools"] = {
        $0.header.grip = .right
        $0.header.drag = .handle
    }
    return a
}
```

Pass the result to `PanelWorkspace(store: store, appearance: panelAppearance()) { id in … }`. Use `PanelBackground { _ in Image("Canvas").resizable() }` for an image. Set `fps` when drawing with a timeline. The callback receives the available size, elapsed seconds and motion and transparency settings. You can apply your own SwiftUI shader in this callback. [Aurora](../apple/Sources/DexPanels/Shaders/Aurora.metal) uses a Metal colour effect.

## Jetpack Compose

```kotlin
import androidx.compose.ui.unit.dp
import com.dexagonal.panels.*

val appearance = PanelAppearance(
    background = PanelBackground.Aurora,
    defaults = PanelStyle(
        material = PanelMaterial(MaterialKind.Glass, opacity = 0.72f, blur = 14.dp),
        header = PanelHeader(tabStyle = TabStyle.Pill, separator = HeaderSeparator(visible = false)),
        shape = PanelShape(ShapeKind.Continuous, size = 16.dp)
    ),
    group = { group, style ->
        if (group.tabs.size > 1) style.copy(
            header = style.header.copy(position = HeaderPosition.Bottom)
        ) else style
    },
    panels = mapOf("tools" to { style ->
        style.copy(header = style.header.copy(grip = Grip.Right, drag = DragSource.Handle))
    })
)
```

Pass the result to `PanelWorkspace(store, appearance = appearance) { id -> … }`. Supply a composable to `PanelBackground` for static or animated artwork. Reading `context.seconds` inside `drawBehind` redraws the layer without recomposing the whole workspace. `PanelBackground.shader(source)` expects AGSL with `uniform float time` and `uniform float2 resolution`. See the [built-in shader](../android/panels/src/main/java/com/dexagonal/panels/ShaderLayer.kt).

## Collapsed tabs

Set `collapse` on the same panel style as the header and material. A workspace can supply defaults, a group rule can choose a presentation for each orientation, and a panel rule can override a single action. The [integration guide](integration.md#collapse-and-preview-groups) lists defaults and gestures. These examples show icons on the strip, open a live preview on hover and expand on click or tap.

| Renderer | Example | Icon source |
| --- | --- | --- |
| DOM and React | `{ collapse: { tabs: 'icons', hover: 'overlay', click: 'expand', hoverDelay: 250 } }` | `PanelView.icon(document)` |
| GPUI | `PanelCollapse { tabs: CollapsedTabs::Icons, hover: StripAction::Overlay, click: StripAction::Expand, hover_delay_ms: 250 }` | `Options.icons` maps source IDs to glyph strings. A custom `Part::Tab` can render an application icon. |
| SwiftUI | `PanelCollapse(tabs: .icons, click: .expand, hover: .overlay, hoverDelay: 250)` | `Panel.icon` supplies an SF Symbol name. |
| Compose | `PanelCollapse(tabs = CollapsedTabs.Icons, click = StripAction.Expand, hover = StripAction.Overlay, hoverDelay = 250)` | `Panel.icon` supplies a composable. |

Use `group.collapsed` in a group rule. An x split collapses to a vertical strip and a y split to a horizontal strip. An expanded group has no collapsed axis. If you replace a tab’s content, use the same axis to choose its label or icon. Dex keeps ownership of the button, keyboard actions and accessible name.

In web Signal Lab, choose **Collapsed** to display workspace defaults in the footer. Open **Panel appearance**, select a panel and choose **Header**. Change one action, choose a different label style or set the hover delay. Each field inherits its workspace value until you change it. Choose **Use workspace settings** to remove the selected panel’s overrides for its collapsed tab. The native examples use **Aurora** for icon previews and **Paper** for labels with hover previews.

Aurora puts the selected tab’s dot in the corner of icon-only tabs. When adding a status badge to a custom tab, draw it over the icon’s container so the icon stays centred. In web Signal Lab, `.dx-icon-tab .lab-status` positions the dot independently of the icon.

![Signal Lab showing the Library preview from the right strip. The bottom strip and the click and hover settings remain visible.](images/collapsed.jpg)

## Controls and interaction

Each renderer exposes eight places to supply native content. On the web use the lower camel case names under `appearance.components` or their capitalised React equivalents. Use `Appearance.component` in GPUI and `PanelAppearance.component` on mobile. The native callback receives context and the default visual. Return that visual for every part you leave unchanged.

| Part | Typical use |
| --- | --- |
| `Header` | Add a toolbar or a document status indicator beside the tabs |
| `Tab` | Combine a title, an icon and an unsaved indicator |
| `DragHandle` | Draw a different grip while retaining the gesture |
| `Actions` | Add app buttons beside the panel controls |
| `Menu` | Add or group commands in the panel menu |
| `Divider` | Change the visible bar while keeping the resize target |
| `DropIndicator` | Paint a custom preview inside the proposed destination |
| `Surface` | Put an image, texture or app-drawn layer behind the content |

Render the supplied children for any built-in functionality you want to keep. For example, replacing an entire header also replaces its tab list, actions and drag controls. Keep the replacement accessible and provide another route to any commands you remove. Treat panel chrome as transient. Keep persistent state with the panel ID in your app.

- Choose a top, bottom or hidden header. A bottom header moves the tab insertion targets too. The label font, colour, background, height, padding and tab spacing can change independently. SwiftUI keeps at least 44 points for a visible header and Compose keeps 48 dp. Sheets retain a dismissal control.
- Select plain, underlined, pill or boxed tabs. Put the grip on the left or right, or hide it. Choose all drag sources, the grip only, the empty part of the title bar only, or tabs only. Enable a visible grip when using grip-only mode. Hiding a grip leaves the other enabled sources available.
- Use the catalog to forbid dragging, moving, resizing or transferring. Appearance rules cannot grant a capability the catalog denies. Keyboard commands still use the same permission checks.
- Set divider colour and thickness independently from the layout gap. Set the drop indicator colour, fill or opacity and corner radius independently from the panel border.

## Materials, light and geometry

Use a solid surface for an opaque editor. Translucent surfaces tint the background. Glass adds frost and a highlight. Acrylic uses a denser default tint and blur. For custom artwork, use a custom material and supply a surface component. Set opacity to zero if it should show just the artwork. Keep the app's own content background transparent where the material should show through.

Opacity and highlight range from 0 to 1. Saturation ranges from 0 to 4, with 1 preserving the original colours. Blur ranges from 0 to 64 logical units. Width, corner sizes and glow radii use CSS pixels, GPUI logical pixels, points or dp. Set glow strength for focus, hover and dragging on the border or, on the web, with `effects`. Hover requires a pointing device.

Choose a square, rounded, continuous or chamfered outline. List four corner sizes in clockwise order starting at the upper left. Custom polygons take 3 to 256 points in unit coordinates relative to the frame. An invalid point count or an out-of-range coordinate falls back to a rectangle. For example, `[[0,0],[0.92,0],[1,0.12],[1,1],[0,1]]` cuts the top right corner. Keep interactive controls inside the outline. The layout engine allocates rectangles so changing an outline preserves split ratios. The renderers use the shape when testing panel drop targets. GPUI draws custom paths but clips arbitrary child elements to rectangular bounds. Inset opaque GPUI content if it approaches a cut edge.

### Keep the background inside the panels

By default, one background covers the workspace. Signal Lab’s Aurora preset keeps the gaps, rounded corners and cutouts clear so the workspace colour shows through. Each window still runs one shader. Resizing a split moves the outline with the divider, and collapsing a group shrinks the outline to the visible strip. The glow remains outside the outline.

| Renderer | How to enable it |
| --- | --- |
| DOM and React | Import `panelBackground` from `@dexagonal/panels-dom/materials`. Wrap a CSS background or a renderer, for example `background: panelBackground('linear-gradient(130deg, #10274e, #bb498a)')`. |
| GPUI | Set `appearance.clip_background_to_panels = true`. The cached foreground draws the cutouts at display resolution. |
| SwiftUI | Set `appearance.clipBackgroundToPanels = true`. The mask follows each visible panel’s frame in the dock, comparison view and compact view. |
| Compose | Set `clipBackgroundToPanels = true` on `PanelAppearance`. Each surface draws its portion of the shared layer through its own shape. |

Set panel outlines with the shape API so that the surface, background and drop targets use the same geometry. Floating panels and temporary previews sit above the dock and leave its background in place.

## Rendering costs and fallbacks

The default theme requires no shader. A workspace background runs once per visible window. All its panels share it. A per-panel surface component is a separate view, so prefer a single workspace layer for expensive animation. Supply a static alternative for devices with reduced motion, reduced transparency or a power-saving policy. All renderers expose those settings. Use a solid tint for reduced transparency and a readable text colour for each theme.

| Renderer | How the effect is drawn | Fallback |
| --- | --- | --- |
| DOM and React | CSS backdrop filters and an optional WebGL fragment or video. The helpers pause while the page or layer is hidden. | CSS background when WebGL is unavailable, the shader is invalid or motion is disabled. Browser media preferences also apply. |
| GPUI | The optional GPU worker samples a 512 × 288 WGSL image and filters the parts under frosted panels. It queues at most one frame per window. | A supplied GPUI background or the theme canvas. Ordinary GPUI elements use tint and sheen. Blur and saturation sample the shader layer. |
| SwiftUI | A shared Metal colour effect and native system materials. The OS controls the appearance of the underlying material. | Static gradient for Aurora. The renderer follows system motion, transparency, scene activity and low-power settings. |
| Compose | A shared graphics layer for background blur on Android 12 and newer. Android 13 and newer can run AGSL. | A static brush for unavailable shaders and a tinted fill on devices without layer blur. Power saving and disabled animations suppress motion. |

The shader languages and native component types differ. Port the visual choices to the host renderer, keep shader code in trusted app assets, and store only a theme identifier or validated user preferences. The layout file contains neither executable code nor theme state.
