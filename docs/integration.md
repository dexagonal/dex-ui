# Embedding Dex Panels

Start with stable panel IDs and a default layout. Keep the document or stream behind each panel in the app. A panel is a view onto that state. It can switch tabs, change parents, or disappear temporarily while a phone shows another view.

The [appearance guide](appearance.md) covers custom headers, tabs, grips, borders, panel shapes, native controls and materials on every renderer. Appearance belongs to the host. A style change leaves saved layouts and the undo stack alone.

Use the same IDs in the catalog, layout and renderer. The examples below use `plot` and `tools`. Save this as `layout.json` for the native mobile examples.

```json
{
  "version": 1,
  "focus": "plot",
  "windows": [{
    "id": "main",
    "root": {
      "kind": "split", "axis": "x", "ratio": 0.65,
      "first": { "kind": "stack", "tabs": ["plot"], "active": "plot" },
      "second": { "kind": "stack", "tabs": ["tools"], "active": "tools" }
    },
    "floats": []
  }]
}
```

## Web

Run `npm ci` and `npm run pack:web` in the Dex UI checkout. This builds and verifies the local tarballs. In a separate app, install the engine and renderer together. Replace the path with the directory you built.

```sh
LIB=/path/to/dex-ui/dist/packages
npm install "$LIB/dexagonal-panels-0.1.0.tgz" "$LIB/dexagonal-panels-dom-0.1.0.tgz"
```

For React, include `"$LIB/dexagonal-panels-react-0.1.0.tgz"` in the same install command. Provide React and React DOM 18.3 or later as peers. Use an ESM bundler with CSS imports. The React and plain DOM examples below are alternative owners of a workspace. Mount one per root.

### Create a store

```ts
import { PanelStore, split, stack, workspace } from '@dexagonal/panels'

const rules = {
  plot: { minWidth: 240, minHeight: 160, split: true, clone: true },
  tools: { transfer: false, minWidth: 192 },
}
const initial = workspace(split('x', 0.65, stack('plot'), stack('tools')), 'plot')
export const store = new PanelStore(initial, rules)
```

To resume, pass saved text through `parseLayout(saved, rules)` before constructing the store. Catch invalid snapshots and use the known default. Save `JSON.stringify(layout)` in a `store.subscribe(({ layout }) => …)` callback. The return value unsubscribes. Persist user preferences such as key bindings separately. Do not mix document contents with layout history.

### Plain DOM

Give the parent a definite height. A host inside a flex or grid layout may need `min-height: 0` and `min-width: 0` so it can shrink.

```html
<main id="workspace" style="height: 100dvh"></main>
```

```ts
import { PanelWorkspace } from '@dexagonal/panels-dom'
import '@dexagonal/panels-dom/style.css'
import { store } from './store.js'

const host = new PanelWorkspace(document.getElementById('workspace')!, store, {
  title: 'Monitor',
  panels: {
    plot: { title: 'Plot', mount: root => { root.textContent = 'Current sample' } },
    tools: { title: 'Tools', mount: root => { root.append(document.createElement('input')) } },
  },
  theme: 'auto',
  tokens: { '--dx-accent': '#166e70', '--dx-radius': '8px' },
  keymap: { extract: 'Control+Shift+KeyE' },
  allowTearOff: id => id === 'plot',
})
```

The same content container moves with its panel. A `mount` callback may return a cleanup function. Use `host.destroy()` when the entire workspace unmounts. Listen for resize and visibility changes if a panel draws charts. `onVisibility(id, visible)` can suspend expensive rendering while the model keeps receiving updates.

Call `host.invoke('extract', 'plot')` directly from a click handler. Use `host.invoke('gather')` to return all panels. For explicit placement use `host.run({ type: 'place', id: 'plot', window: 'main', target: 'tools', zone: 'right' })`. Let the adapter handle operations that may open or close real windows, including undo and redo. Use the headless store directly when no windows need managing.

### React

```tsx
import { Panels } from '@dexagonal/panels-react'
import '@dexagonal/panels-dom/style.css'
import { store } from './store.js'

const options = { panels: { plot: { title: 'Plot' }, tools: { title: 'Tools' } } }

export function Monitor() {
  return (
    <main style={{ height: '100dvh' }}>
      <Panels store={store} options={options}>
        {id => id === 'plot' ? <output>Current sample</output> : <input aria-label="Sample" />}
      </Panels>
    </main>
  )
}
```

Keep `store` and `options` stable across renders. Each ID uses a persistent portal container. The forwarded ref exposes the same `PanelWorkspace` API as plain DOM. Use `usePanelLayout(store)` where a component needs the layout. Create one store per session for multiple workspaces or server-rendered shells. Mount the renderer only in a browser.

### Window and input rules

- A coordinator opens same-origin secondary windows. Browser settings may display them as tabs. New windows require a user gesture and permission to open pop-ups. If blocked, the original panel stays in place. Use `allowWindows: false` for embedded webviews or restricted hosts.
- With a mouse or trackpad in a top-level window, drag a tab, grip or free title area past the outer frame. The workspace captures the pointer until release. Another visible workspace window receives the drop first. Releasing over the desktop requests a new window at the grab point. The browser may constrain its size or position. Escape or lost capture cancels the gesture. Touch keeps its local gestures.
- Set `allowTearOff: false` to disable automatic extraction, or supply an ID predicate as above. The default is enabled. The workspace checks the predicate on press and release. `allowWindows`, movement, dragging and transfer must all allow the gesture. The menu and keyboard shortcut still work when only automatic extraction is off. Embedded frames and panels without automatic extraction use native drag and drop with a temporary token.
- The live node stays owned by the workspace. Use `container.ownerDocument` for new nodes and window-specific listeners. Attach extra fonts or styles through `onWindow`. An independent browser tab with its own store does not join the session.
- Use `labels` to override chrome text, and provide localized view titles. Theme values are `auto`, `dark` and `light`. Change them with `host.setTheme()`. The [CSS tokens](../packages/dom/src/style.css) apply to the root and follow detached windows.
- Use `host.invoke('nextPane')` or `host.invoke('previousPane')` to change the focused pane. The defaults are `Alt+Shift+ArrowDown` and `Alt+Shift+ArrowUp`. These actions visit one tab per visible group. Use `next` and `previous` to include inactive tabs in the current window.
- Use the DOM package’s `display(binding)` to format a shortcut for the local keyboard. The same binding appears as **⌥⇧M** on Mac and **Alt + Shift + M** on Windows. Bindings use physical key codes, for example `Alt+Shift+KeyM`. Use an empty string to unassign an action. Use `onKeymap` to persist edits and `host.setKeymap()` to restore them. Open menus and shortcut editors in every attached window reflect changes immediately. Escape cancels the current operation and cannot be assigned. An editor can call `preventDefault()` for combinations it owns.
- The web renderer reacts to its container. It uses compact mode below 600 CSS pixels in width, below 230 in height or when the layout cannot fit. Set `compactWidth` or switch explicitly with `host.setMode('single')`, `'compare'`, `'focus'` or `'auto'`. Keep device order via `order` and `onOrder`.

See the [plain DOM example](../examples/vanilla/main.js) and [React app](../examples/web/src/main.tsx).

## Rust and GPUI

Use local path dependencies on `crates/dex-panels` and, for GPUI, `crates/dex-panels-gpui`. Match the workspace GPUI version. The core depends on Serde and contains no window, network or graphics code.

```rust
use dex_panels::{Axis, Catalog, Command, Layout, Node, PanelStore, Policy};

fn monitor() -> dex_panels::Result<PanelStore> {
    let rules = Catalog::from([
        ("plot".into(), Policy { min_width: 240., min_height: 160., split: true, clone_tab: true, ..Policy::default() }),
        ("tools".into(), Policy { transfer: false, min_width: 192., ..Policy::default() }),
    ]);
    let root = Node::split(Axis::X, 0.65, Node::stack("plot"), Node::stack("tools"));
    let mut store = PanelStore::new(Layout::new(root, "plot"), rules)?;
    let rev = store.revision();
    let edit = Command::Focus { id: "tools".into() }.into();
    store.dispatch(&edit, rev)?;
    Ok(store)
}
```

Inside a GPUI application, pass this store to `Panels::open`. The rendering callback receives a `PanelFrame` with the panel ID, window, body rectangle and theme. Replace the sample label with an element backed by application state.

```rust
use dex_panels_gpui::{Options, Panels};
use gpui::{div, App, Entity, IntoElement, ParentElement};
use std::collections::BTreeMap;
use std::rc::Rc;

fn open_monitor(cx: &mut App) -> dex_panels::Result<Entity<Panels>> {
    let titles = BTreeMap::from([
        ("plot".to_owned(), "Plot".to_owned()),
        ("tools".to_owned(), "Tools".to_owned()),
    ]);
    let mut options = Options::new("Monitor", titles, Rc::new(|frame, _, _| {
        div().child(frame.id).into_any_element()
    }));
    options.allow_tear_off = true;
    Panels::open(monitor()?, options, cx)
}
```

Retain the returned entity. Use `Panels::open_with` for a custom root view per window, as in the [desktop app](../examples/desktop/src/main.rs). Use `Panels::dispatch` for edits attached to live windows. New hosts open asynchronously and a failed open leaves the layout intact. `Options` supplies two palettes, `translate`, `keys`, `allow_windows`, `presets` and `on_change`. The GPUI actions `Action::NextPane` and `Action::PreviousPane` use `alt-shift-down` and `alt-shift-up`. The shortcut editor uses GPUI-style strings such as `alt-shift-k`. Save the current document and settings from the callback. Keep `edit_policies` off when the app owns the rules.

The native host places a torn-off panel on the display containing the release point and keeps the full frame within its usable bounds. Set `options.allow_tear_off = false` to disable this gesture globally. For individual exceptions, insert IDs into `options.tear_off_disabled` or call `board.set_tear_off("plot", false, cx)` at runtime. Persist `board.tear_off_disabled()` alongside other local preferences. `board.can_tear_off("plot")` also checks the window, movement, dragging and transfer rules.

## SwiftUI

Build and distribute a local package with `scripts/package-swift.sh`. Expand `dist/packages/DexPanels-Swift.zip` and add the resulting DexPanels directory as a local Swift Package dependency. The archive includes a Rust XCFramework for arm64 devices and arm64 simulators. A consuming app needs Swift 6 and an iOS 17 deployment target. It can build without installing Rust.

```swift
import DexPanels
import SwiftUI

@MainActor
func makeMonitor(layout: Data) throws -> PanelStore {
    var plot = PanelPolicy()
    plot.split = true
    plot.clone = true
    var policy = PanelPolicy()
    policy.transfer = false
    return try PanelStore(panels: [
        Panel("plot", title: "Plot", icon: "waveform", policy: plot),
        Panel("tools", title: "Tools", icon: "slider.horizontal.3", policy: policy)
    ], layout: layout)
}

struct MonitorView: View {
    @ObservedObject var store: PanelStore
    @State private var showSettings = false

    var body: some View {
        PanelWorkspace(store: store, settings: { showSettings = true }) { id in
            Text(id == "plot" ? "Current sample" : "Tools")
        }.sheet(isPresented: $showSettings) {
            PanelSettings(store: store)
        }
    }
}
```

Create the store once in the parent with the bytes of `layout.json` or a previously saved snapshot. Persist `onCommit` data and store the separate `onPreferences` values for the keymap and policies. Use `PanelTheme` and `PanelLabels` for brand and locale. See the [app's storage and settings](../examples/ios/SignalLab/SignalLabApp.swift).

## Jetpack Compose

Build the native library first with `scripts/android-core.sh`. In the Android workspace, depend on `project(":panels")`. For an independent Gradle project, run `./gradlew :panels:assembleRelease` from `android`, copy `panels/build/outputs/aar/panels-release.aar` into the app's `libs` folder, and declare its Compose dependencies. A file dependency does not carry Maven metadata.

```kotlin
dependencies {
    implementation(files("libs/panels-release.aar"))
    implementation(platform("androidx.compose:compose-bom:2025.10.01"))
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.foundation:foundation")
}
```

Use a Compose-enabled Android app, minimum SDK 26, with an arm64-v8a or x86_64 target. The AAR includes both JNI libraries. Pass the JSON text to one store per workspace.

```kotlin
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import com.dexagonal.panels.*

fun makeMonitor(layout: String, save: (String) -> Unit) = PanelStore(
    listOf(
        Panel("plot", "Plot", PanelPolicy(split = true, clone = true)),
        Panel("tools", "Tools", PanelPolicy(transfer = false))
    ),
    layout, save
)

@Composable
fun Monitor(store: PanelStore) {
    var settings by remember { mutableStateOf(false) }
    PanelWorkspace(store, settings = { settings = true }) { id ->
        Text(if (id == "plot") "Current sample" else "Tools")
    }
    if (settings) PanelSettings(store) { settings = false }
}
```

Hold the store in a retained model or remember it and restore a saved snapshot after recreation. Provide `PanelTheme` and `PanelText` for brand and locale. Use `onPreferences` for keymap and policy changes. See the [Android showcase](../android/showcase).

## Collapse and preview groups

Pass any tab ID in a docked group. A collapse hides the whole stack and gives its sibling the space. The saved split keeps its ratio, tab order and selection. Restoring a saved layout, undoing or redoing an edit, and resizing the window all use that same split. An app can keep its document and editor state keyed by view ID.

| Action | Web | Rust command | Swift | Kotlin |
| --- | --- | --- | --- | --- |
| Collapse | `store.collapse(id)` | `Command::Collapse { id }` | `store.collapse(id)` | `store.collapse(id)` |
| Restore the previous tab | `store.expand(id)` | `Command::Expand { id, select: false }` | `store.expand(id)` | `store.expand(id)` |
| Expand and select this tab | `store.expand(id, true)` | `Command::Expand { id, select: true }` | `store.expand(id, select: true)` | `store.expand(id, select = true)` |

Use `host.invoke('toggleGroup', id)` in DOM or React to move keyboard focus with the action. In GPUI, call `Panels::dispatch`. The rebindable shortcut is **⌥⇧H** on Apple keyboards and **Alt + Shift + H** on Windows, Linux and Android. The panel menu, the strip’s expand button and a double-click or double-tap on the divider also work. To centre a resizable divider on the web, press **Enter** on it or **Shift** and double-click. Desktop supports **Shift** and double-click.

`PanelStyle.collapse` configures the tabs while the group is collapsed. Apps can set each field separately, including different actions for a tap and a mouse hover.

| Field | Default | Choices |
| --- | --- | --- |
| `tabs` | `both` | `icons`, `labels` or `both`. Icons use the panel’s icon, with the first letter as a fallback in icon-only mode. The full title stays available to assistive technology. |
| `click` | `expand` | `expand`, `overlay` or `none`. Applies to a click, tap or tab activation. |
| `hover` | `none` | `expand`, `overlay` or `none`. Touch users can use the click action and the expand button. |
| `hoverDelay` | `300` | Milliseconds from 0 to 5000. In GPUI the field is `hover_delay_ms`. |

This example puts icons on the side, labels along the bottom and a tap-to-preview action on Notes. The other tabs expand on click.

```ts
import type { Appearance } from '@dexagonal/panels-dom'

const appearance: Appearance = {
  workspace: { collapse: { hover: 'overlay', hoverDelay: 250 } },
  group: (group) => ({
    collapse: { tabs: group.collapsed === 'x' ? 'icons' : 'labels' },
  }),
  panels: { notes: { collapse: { click: 'overlay' } } },
}
```

Pass `appearance` to `PanelWorkspace` or React `Panels`. To update a running workspace, call `host.setAppearance(appearance)` or change the React prop. A custom tab receives the collapsed axis. The [appearance guide](appearance.md#collapsed-tabs) covers native equivalents and icon providers.

An overlay uses the real panel content. It leaves space allocation, selection and undo history alone. A hover preview waits 180 ms on exit so the pointer can cross the gap. A preview opened by clicking stays open when the pointer leaves. Click the same tab, use the close control, press **Esc** or click outside to dismiss it. **Pin open** expands the group and selects the previewed view in one undoable edit. On the web, **Tab** from an open preview’s tab enters its content. Setting both actions to `none` keeps the expand button available.

For a custom renderer, inspect `Group.collapsible`, `Group.collapsed`, `Group.overlay` and `Divider.toggle` in the projection. A collapsed x split produces a 44-unit vertical strip. A collapsed y split produces a 44-unit horizontal strip. The preview rectangle fits inside the same parent. The split stores `collapsed: 'first' | 'second'` alongside its existing ratio. Keep preferences and open previews outside the saved layout. A compact switcher shows all the views and restores the strips when space permits.

Only a direct stack child of a split can collapse. A split can have one collapsed child. A `resize: false` rule anywhere in that split blocks collapse. It still allows expansion so a change of permissions cannot strand a hidden group.

## Split and clone panels

Register a panel once. Its policy controls which commands can create more views. Set `split` to offer **Split right** and **Split below**. Set `clone` to offer **Clone as tab**. Rust names this field `clone_tab` and serializes it as `clone`. Each permission works independently of the other and of dragging, moving and resizing. Dragging an existing view to a dock edge still uses the move rules.

| Action | Web | Rust command | Swift | Kotlin |
| --- | --- | --- | --- | --- |
| Split right | `store.split(id, 'x')` | `Command::Split { id, axis: Axis::X }` | `store.split(id, axis: .x)` | `store.split(id, PanelAxis.X)` |
| Split below | `store.split(id, 'y')` | `Command::Split { id, axis: Axis::Y }` | `store.split(id, axis: .y)` | `store.split(id, PanelAxis.Y)` |
| Clone as tab | `store.clone(id)` | `Command::Clone { id }` | `store.clone(id)` | `store.clone(id)` |
| Close copy | `store.closeCopy(id)` | `Command::CloseCopy { id }` | `store.closeCopy(id)` | `store.closeCopy(id)` |

Hold **⌥⇧** on Apple platforms or **Alt + Shift** on Windows, Linux and Android. Press **L** to split right, **D** to split below, **C** to clone as a tab or **X** to close a copy. All four bindings can be changed. When an action is unavailable on the focused view, its key stays available to the host app.

Split and clone return the new view ID on web and mobile. Mobile returns `nil` or `null` on failure and records `lastError`. Rust callers can read `store.layout().focus` after a successful dispatch. In a live GPUI workspace, send the command through `Panels::dispatch`. In the DOM or React host, use `host.invoke('splitRight', id)`, `'splitBelow'`, `'clone'` or `'closeCopy'` to also move keyboard focus.

Use the registered ID to look up a shared resource and the view ID for local state such as scroll position. Treat both IDs as opaque. An ID can be reused after a view closes.

| Renderer | How to render a copy |
| --- | --- |
| DOM | `mount(container, viewId, copiedFrom)` runs once per live view. Create fresh elements. Return a cleanup function to release listeners and subscriptions. `copiedFrom` identifies the immediate view when splitting or cloning and is absent on load or undo. |
| React | The child function receives `(source, viewId)`. Each portal is keyed by view ID. Keep shared data in a common model. |
| GPUI | Match `frame.source` to choose the content. Key editor entities by `frame.id` and release them when a view leaves the layout. |
| SwiftUI | A single content argument remains the registered ID. Use `{ source, viewID in … }` for separate view state. |
| Compose | The content argument is the registered ID. Read `LocalPanelViewId.current` in the composable to get the instance ID. |

Copies can split or clone again. Every generation uses the original panel’s current permissions, minimum size and appearance. Dock a floating panel before creating another view. A split affects only the selected tab group. A narrow screen shows the focused copy in the switcher and keeps the full split tree for wider screens. Closing a copy selects a neighbouring tab or pane and removes an empty secondary window.

Layout snapshots record the extra views under `copies`. Keep drafts and application data in your own model. Existing views remain usable after you disable creation. On import the store checks each copy against the host policy. When a user preference limits only future creation, load the saved layout with the host's allowed capabilities, then apply those preferences with `configure`.

## Layout, preferences and permissions

| Setting | How to use it |
| --- | --- |
| `move` | Disable direct repositioning while keeping activation available. The Rust field is `movable`. |
| `drag` | Disable pointer moves while retaining explicit commands. |
| `transfer` | Keep a panel in its current logical window. It may still move within that window. |
| `resize` | Lock manual sizing of a float or affected dividers, including when a protected tab is inactive. |
| `float` | Disallow floating a docked panel. |
| `split` | Allow another view in a new pane to the right or below. |
| `clone` | Allow another view as a neighbouring tab. |
| `minWidth`, `minHeight` | Set minimum sizes in logical units. Use CSS pixels, points or dp. |

Split and clone default to off. Move, drag, transfer, resize and float default to on. Dimensions default to 168 by 120. To keep Tools docked in the main window, include it there in the initial document and disable both transfer and floating. Disable movement and resizing too for a locked placement. A viewport change still triggers adaptive reflow. A locked panel is never stranded when its host closes.

The application owns the catalog. Compute the intersection of host rules and any user preferences before calling `configure`. Use a full replacement catalog on web and Rust. A policy change clears layout history. The samples opt into editing permissions to demonstrate the feature. Leave the editor off for mandatory rules. Validate imported documents against the desired starting placement before constructing the store. A policy describes future operations. It cannot infer where a panel was supposed to start.

Link two parallel splits in a preset with the same `link` identifier and compatible geometry. They share a constrained ratio. See [Grid](../examples/web/src/workspace.ts). Keep the revision from the start of a gesture and pass it with the final command. A stale revision must be retried against fresh geometry. Use `recover` only when a real host has disappeared.

### Mobile behavior

SwiftUI and Compose use Rust for committed layout commands through a C ABI or JNI. They track gesture previews locally. Each store owns one app scene. On import it recovers panels from detached windows. Keep the original desktop document if you intend to reopen its separate windows later.

- Use `layout()` for portable JSON and `snapshot()` for local storage that includes mobile switcher order. Store large resources and drafts separately.
- Drag an unused title area immediately or hold a tab before dragging. On a phone, drop onto a switcher item to reorder. On a tablet, drop in the centre to tab, along an edge to split, or beside a tab to insert. Menus provide tap alternatives.
- Native hosts offer comparison from 600 by 300 logical units if both panels fit. They try the dock at 730 by 410 and use compact mode if the tree is too large. A reduced height such as the on-screen keyboard can change the projection.
- With a hardware keyboard, hold **⌥⇧** on iPad or **Alt + Shift** on Android. Up and Down focus visible panes in a dock or comparison. Left and Right cycle all views, B and A move the focused item earlier or later in the switcher, Z and Y undo and redo, and K opens settings if the host supplies it. Use `PanelBindings` to rebind or clear actions. The desktop and web defaults are in the [specification](panels.md#keyboard-and-accessibility).
