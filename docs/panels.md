# Dex Panels specification

**Version 1 of the layout contract · Dex UI · December 2026**

Dex Panels arranges application-owned views. An IDE, a monitoring console and a signal editor can register different content with the same layout engine. No renderer needs a product account, network access or a service.

## The experience to preserve

Open a conversation, a diff and a terminal. Put the diff on a second screen, move the terminal below it, switch projects in the conversation and disconnect the display. The diff and terminal must remain reachable with their original projects, the conversation must keep its draft and the terminal must have only one input owner. Opening the same arrangement in a narrow window must not write a phone layout over it.

Use the standalone **Signal Lab** to exercise that contract. A choice of signal and its parameters drives multiple panels. Move a plot between windows and adjust a parameter from the first window. Both windows must reflect one model. The same interaction must work on a phone with a single visible panel and on a tablet with two.

## Ownership

| Object | Owner and lifetime |
| --- | --- |
| Resource | Application session. A document, stream, task or instrument may outlive every window. |
| Panel | A registered source of content, appearance and permissions. Its original view uses the registered ID. |
| Copy | A separate view with its own ID. Its source always points directly to a registered panel. |
| Stack | Ordered tab IDs and one active member. Contains no view objects. |
| Split | Two subtrees, a logical axis and a preferred share for the first child. Nest them to create arbitrary rows and columns. |
| Float | A panel above a window's tree with a logical rectangle and stacking order. |
| Window | One dock root, possibly empty, and independent floats. The main window survives extraction of its last panel. |
| Workspace | A versioned document, active panel and one writer coordinating all open windows. |
| Renderer | Native views, focus handles, gestures, drag preview, window handles, display metrics and theme. |

The registry supplies localized titles and render functions, minimum sizes and explicit permissions. A product can implement pinned versus follow-selection behavior by binding a resource to a panel. The engine is unaware of the resource or binding. Store drafts, credentials, privileged handles, file paths and network connections outside layout JSON and undo history. Use application state keyed by ID for content that must survive a cross-window remount. A layout change must never send a prompt, execute a terminal command or start a second stream.

## Portable document

Use UTF-8 JSON with a version, logical window IDs, a focused panel and ordered window records. IDs are non-empty, stable ASCII identifiers, at most 96 bytes, containing letters, digits, dot, colon, underscore or hyphen. The reserved window ID is `main`. Source addresses for splitters are paths of left and right branches from the current root. Only use them against the revision that produced them.

```json
{
  "version": 1,
  "focus": "plot",
  "windows": [{
    "id": "main",
    "root": {
      "kind": "split", "axis": "x", "ratio": 0.6,
      "first": { "kind": "stack", "tabs": ["plot"], "active": "plot" },
      "second": { "kind": "stack", "tabs": ["controls", "notes"], "active": "controls" }
    },
    "floats": []
  }]
}
```

Floats store a panel ID and a normalized frame `{x,y,w,h}` relative to the window's usable area. Clamp restored geometry before presenting it. Exact monitor identity and OS coordinates stay local to the host. A saved document expresses intent. The renderer projects it into available space, excluding toolbars, safe areas and keyboard occlusion. Resizing the viewport and changing orientation never mutate preferred shares.

### Invariants

- The first window is `main` and window IDs are unique. Each registered panel has exactly one placement. Each stack has one or more distinct tabs and selects a member. The focused panel exists and is active in its stack or floating.
- Count originals and copies together. Accept 1 to 512 views per workspace and a tree depth of at most 32 with the root at depth zero. Minima must be finite and between 1 and 100,000 logical units. The mobile bridge caps a request at 1 MiB.
- Each entry in the optional `copies` map has one placement. For example, `"plot.2": {"source":"plot","kind":"split"}` records a new pane. The kind is `split` or `clone`. It identifies the permission used to create the view. Later docking changes its placement. The map contains no application data or permissions.
- A split is binary. Its ratio is finite and strictly between zero and one. Empty stacks disappear and a single surviving child replaces its parent. A secondary window that loses its last panel closes.
- A split can mark its `first` or `second` child as `collapsed` when that child is a stack. Keep the ratio, ordered tabs and active ID intact. Nested splits may each have one collapsed child. Omit the field for an open split. A preview is temporary and never enters the document.
- A command either returns a valid replacement or an identifiable error. It cannot partially remove a source. Stale drag targets, unknown IDs, cyclic or excessively deep trees, incompatible versions and malformed geometry must not alter a working workspace.
- The host validates a restored document against its current catalog and capabilities. Keep the last good layout or fall back to a known template on failure. Import and export must never include application content. A future version needs an explicit migration or a clean version error.
- Keep undo scoped to layout edits. A whole drag is one edit. View selection alone must not flood history. New edits invalidate redo. Policy changes invalidate incompatible history. Revalidate restored placements.

## Commands and feedback

| User intention | Command semantics and preview |
| --- | --- |
| Focus a panel | Activate its tab. Raise a float. Transfer keyboard focus to the receiving view using the host adapter. |
| Reorder | Drop before or after a tab. Show an insertion line. Resolve the index after removing the source. |
| Stack | Drop in a group's centre. Append to its tabs and select the incoming panel. |
| Dock at an edge | Move an existing view to the left, right, top or bottom edge. Split the target group, defaulting to equal shares. Treat a whole-window target separately from a local target. |
| Split right or below | Create a view of the same panel beside the selected stack. Use equal shares along x or y. Preserve the stack and focus the new view. |
| Clone as tab | Insert a new view after the selected tab in its current stack and focus it. |
| Close copy | Remove an extra view. Prefer its own stack or the surviving sibling when returning focus. Keep the registered panel. |
| Collapse | Hide a docked stack’s content. Keep a 44-unit strip on its edge and give the rest to its sibling. Keep the strip reachable even if the expanded header is hidden. |
| Expand | Restore the saved ratio within the current size limits. Use the previous active tab unless the caller asks to select a specific tab. |
| Preview | Show a live view over adjacent content. Keep the dock’s dimensions, selection and history unchanged. Pinning the view expands its group and selects the tab in one edit. |
| Resize | Drag a separator or use arrows. Clamp to both subtree minima. Snap to halves, thirds and independent parallel dividers within five logical units. Prefer the closest valid stop. Double-click toggles an adjacent group. Shift-double-click centres a resizable divider. |
| Align | Equalize a split or use aligned rows in a grid. Matching dividers can share a ratio. Constrain the shared move to all participants. |
| Float | Move above the current dock. A title grip repositions it. A corner or a command resizes it. Dock through the menu or a drop. |
| Extract | Open a secondary window from a user action, then commit a move. Its dock accepts tabs, further splits and panels from any other window. |
| Gather | Return secondary arrangements to the main window. Respect ordinary transfer restrictions. Preserve all IDs and the active panel. |
| Recover | On actual loss of a host, reclaim its panels exactly once even if gathering was disabled. Rebind the lost window's restricted panels to an accessible home, or use an app-supplied recovery window. |
| Focus mode | Temporarily fill available space with one panel. Escape restores the previous tree and focus. |
| Presets | Apply a named complete layout through validation. Give the app ownership of names and bindings. Preserve a safe undo path. |

### Collapsed groups

The immediate parent determines the strip orientation. An x split gives the group a vertical strip, a y split a horizontal one. A divider restores its collapsed child first. Otherwise, it toggles its direct stack child. With two stacks it picks the smaller one, preferring the second in a tie. A divider between two nested splits keeps its equalize action. Collapsing requires resize permission throughout that split. Users can always expand a collapsed group.

The compact switcher exposes every tab and keeps the saved split tree. A wider viewport restores the strips. A floating view and the only stack in a window have no sibling to receive space. Omit collapse there.

Render each tab with its own [collapse settings](integration.md#collapse-and-preview-groups). Keep a full accessible name, a selected state and an explicit expand button in every mode. A hover preview must allow time to move the pointer into its content. A pointer leaving an interactive preview must not discard a draft.

### Title bars and drag feedback

| Starting point | Result |
| --- | --- |
| Empty part of a docked title bar or its grip | Pick up the active panel. Other tabs stay in the stack. |
| Individual tab | Pick up that tab, including an inactive one. On native touch surfaces, hold it before moving. |
| Empty part of a floating title bar | Move the frame within its window. Use its tab to dock locally. |
| Desktop tab, grip or free title area released outside the window | Dock into an existing workspace window under the pointer. Otherwise open a new window when allowed. |
| Menu, extraction button, focus button or resize corner | Run only the control's own action. |
| Phone title bar to switcher item | Change local order. Preserve the underlying split tree. |
| Content area | Leave scrolling, editing and text selection to the application. |

<img src="images/tear-off.png" width="760" alt="Notes is ready to open in a new window. A single drag label stays at the right edge and a release hint appears at the bottom.">

Apply the same move and drag permissions to the grip, free title area and tabs. A disabled handle must leave buttons and tab activation available. The operating system's own window title bar still moves the window.

Drag feedback starts after a short movement threshold. Keep exactly one panel label beside the pointer, mark the source and draw a preview over the destination. On web, suppress the native drag image when drawing a custom label. Clear the previous window's label when crossing into another workspace surface. Distinguish an invalid target with text as well as color. Cancel on Escape, loss of pointer capture, a stale revision or OS interruption. Keep destructive decisions out of pointer movement. The accessible alternative is a destination menu or keyboard command.

### Permissions

The host configures each panel and can expose a subset as editable preferences. A user preference can restrict an app permission. It cannot grant an operation forbidden by the host. Resolve current policy before preview and again at commit. The input source is part of the command.

| Setting | False means |
| --- | --- |
| move | Block direct relocation including explicit commands and tab reordering. Keep activation available. |
| drag | Block pointer relocation. Keep explicit menu and keyboard operations if permitted. |
| resize | Disable manual resizing of that float or any divider affecting the panel, including an inactive tab. Adaptive reflow still runs. |
| transfer | Keep the panel in its current logical window. It may still move within that window. |
| float | Deny entry into the floating layer. Permit docking an existing float if allowed. |
| split | Prevent new split views. Defaults to false. |
| clone | Prevent new tab copies. Defaults to false. |

When a view cannot split, clone or close, omit the corresponding menu items and leave their keyboard shortcuts available to the host. A copy can still close after its creation permission changes.

The host may omit support for extra OS windows or floats, especially on mobile. Disable or omit those commands and retain an in-window alternative. Closing an OS window is an exceptional recovery event, never a shortcut for ordinary transfers. Layout permissions govern placement. They do not authenticate users or authorize application data access.

## Native mobile and adaptive layout

Use SwiftUI with UIKit integration where necessary and Jetpack Compose on Android. Both consume Rust commands. There is no JavaScript engine, DOM, WebView or React Native runtime in either mobile renderer. Keep touch recognition, interactive animation, accessibility and drawing in platform UI code. The choice avoids a web runtime in the native sample. It does not by itself establish a performance advantage.

| Available content area | Presentation |
| --- | --- |
| Narrow phone, split-screen app or keyboard-reduced height | One active panel. A thumb-reachable switcher gives every panel a name and a tap target. Overflow opens the full list. Expose secondary controls in a sheet. |
| Tablet, foldable or wide phone | Allow a two-panel comparison if both minima fit. Reordering or changing the comparison pair is explicit. |
| Large tablet with pointer or desktop | Show the preferred splits when feasible, with adjustable separators, keyboard commands and window controls according to host capability. |

1. Compute minimum width and height bottom-up. A stack uses the greatest minima of all tabs. A split adds minima along its axis, takes their maximum across it and reserves the gutter.
2. Place the preferred tree when it fits. Clamp the first extent into the feasible interval, round once and give the remainder to its sibling. Avoid fractional gaps. Width and height are logical points, dp or CSS pixels.
3. When the tree cannot fit, keep the selected view and offer an adaptive comparison or switcher. Never leave a hidden panel without a way to select it. Compact floats become ordinary reachable entries. A phone-only preference such as switcher order belongs to the device.
4. Give scrolling and text selection priority over drag. Start touch movement from an explicit handle or an intentional hold. Provide tap alternatives for every drag. Use at least 44 pt on Apple touch surfaces and 48 dp on Android. Respect keyboard insets, dynamic text, screen readers, reduced motion and hardware keyboards.
5. Keep the selected view visible across rotation, backgrounding and resizing. Restore the wide arrangement once it fits. On hosts without secondary windows, recover detached views into a local workspace before displaying them. Prefer explicit placement over launching unsolicited windows.

## Keyboard and accessibility

Register actions by semantic ID. The default modifier pair is **⌥⇧** on Apple keyboards and **Alt + Shift** on Windows, Linux and Android. Expose visible shortcut help, rebinding, clearing, conflict feedback and a reset. Keep keymaps separate from saved arrangements and allow the app to override the defaults. Scope handlers to the active workspace. Do not steal composition, typing, system, editor or terminal shortcuts.

| Keys after modifiers | Action |
| --- | --- |
| Up, Down | `previousPane`, `nextPane`. Move focus to the selected tab of the previous or next visible pane. |
| Left, Right | `previous`, `next`. Visit every panel in the current window, including inactive tabs. |
| M | Move. Tab cycles destinations, arrows choose an edge, Space stacks, Enter confirms, Escape cancels. |
| R | Resize the current float or focus the nearest enabled separator that affects this panel. Arrows adjust the size. Enter centres a separator. |
| F, W, G | Float or dock, extract, gather |
| H | `toggleGroup`. Collapse or expand the current docked group. |
| L, D | `splitRight`, `splitBelow`. Open a copy to the right or below. |
| C, X | `clone`, `closeCopy`. Open another tab or close the focused copy. |
| Z, Y | Undo, redo layout |
| P, K | Panel menu, shortcut settings |

Use the platform’s shortcut labels in menus and editors. On Apple platforms, show **⌃** (Control), **⌥** (Option), **⇧** (Shift) and **⌘** (Command) in that order, without separators. On Windows, use **Control**, **Alt**, **Shift**, **Win** and **Space** with a plus sign between keys. Linux and Android use **Ctrl** and **Meta**. Changing the display format leaves the binding and accessible key names intact.

By default, visit docked groups in split-tree order, then floats in ASCII panel ID order. Raising a float preserves its position in both keyboard cycles. Up and Down continue through other windows of the same workspace in document order and wrap. Left and Right stay in the current window. In a comparison, focus can change sides while both panes stay in place. Focus commands preserve panel ownership, permissions and layout undo history. In a single-pane view, use Left and Right with the modifiers to change views. Plain Left and Right on web tabs select adjacent tabs in the same strip.

On the web, the placement guide takes focus during a keyboard move. Returning to an editor cancels the move so Space and Enter work in the editor again.

In the web and GPUI panel menus, highlight the current command. Up and Down wrap, Home and End reach the first and last command, and a letter finds the next matching label. Enter and Space activate. Escape dismisses the menu and returns focus. Tab and Shift + Tab walk commands. On the web they leave the menu at its ends. The menu shows the current bindings beside Previous pane and Next pane.

Native mobile exposes a smaller hardware keymap. Up and Down walk the visible panes of a tablet dock or comparison. Left and Right cycle views in local switcher order. Z, Y and K keep their meanings. B and A move a switcher item earlier and later. The host can replace or disable bindings. When multiple windows are unavailable, omit window actions.

Expose semantic tabs, labelled buttons, selected state and adjustable separators. Restore focus after a menu closes, a panel transfers or a window disappears. Announce a completed action or a refusal once. Theme tokens cover canvas, surfaces, ink, muted text, outlines, focus, selection, target overlay, gutter and corners. The app supplies content visuals and localized messages. Support both light and dark appearances.

## Appearance and materials

Each renderer resolves application defaults, workspace settings, group rules and panel-specific overrides in that order. Resolve the frame from the active panel and each tab from its own ID. Keep styles, component functions, shader code and animation state outside the layout and its history. Apply changes to existing windows as well as future windows.

The [appearance contract](appearance.md) includes header placement and typography, tab selection, drag sources, grip position, per-corner and polygon shapes, borders, lighting, surfaces, dividers and drop indicators. The visible header location determines the tab insertion area. A grip is a drag source only if both move and drag are permitted. An application can replace native visuals and keep the default controls for keyboard and assistive access. Maintain an independent way to invoke commands if the app hides a header.

Keep animation optional. Share a background per workspace window, bound frame rates and stop work on hidden windows. Provide a static alternative for power saving, reduced motion and unavailable shaders. A reduced-transparency request takes precedence over material opacity. The core reserves rectangles, so changing a shape or material never changes split ratios.

## Window transactions

One coordinator owns the document. Open a host before removing a panel. For browsers, create the app-owned window synchronously from a user gesture. If blocked, keep the panel intact and explain the fallback. Mount only trusted app chrome in a satellite. Keep pointer-capture state inside the coordinator. For native browser drag events, send only a temporary move token. Reject unsolicited drops. Commands from a secondary window pass through the same writer. Use an explicit destination picker when the OS cannot expose continuous drag coordinates.

On desktop, track a title drag beyond the viewport in signed screen coordinates. Reserve the entire window frame, including toolbars, so a failed docking attempt inside a window cannot open another one. Outside all visible workspace windows, show the new-window hint. Re-evaluate the release point even if there was no final move event. Cancel on Escape, capture loss or a stale layout. Create the host only on release. Place the grabbed point under the pointer where the window system permits it. The OS may keep the frame within the display's usable area.

The host can disable this gesture globally or for individual panels. Movement, drag and transfer permissions all apply. Disabling only automatic extraction leaves explicit extraction and existing-window transfers available. Never infer a desktop release from a cancelled native browser drag. Touch gestures, resize handles and keyboard placement retain their original semantics. Keep screen coordinates out of portable documents and history.

When moving into an existing window, resolve its current dock and policy, preview the exact change, commit once and restore focus. Close empty windows after commit. Guard close callbacks against double recovery. On restart restore access to detached panels before requesting permission for new windows. Automatic monitor selection, unattended restoration and multi-process session management are separate host capabilities.

## Performance and release gates

Measure build outputs and fixtures. Targets are budgets, not observations.

- Aim for at most 30 KiB gzip for the essential web engine, binding and chrome, excluding peer React and demo assets. Report optional packages separately. No dependency on an icon font, global store or network.
- On a named test machine, target under 2 ms p95 for 32-panel geometry and hit testing. Report actual frame timing separately. A microbenchmark cannot establish 120 Hz rendering.
- Limit drag projection to one visible update per frame. Persist only commits. Keep view models stable, avoid rebuilding unrelated content and redraw heavyweight graphics only when visible.
- Exercise 50 transfer and recovery cycles, compact-to-wide projection, delayed signals, policy changes, a blocked window, invalid input and an unsaved draft. Flag real-device, mixed-DPI and OS coverage gaps explicitly.

The [verification report](verification.md) records measured results and remaining checks. The initial standalone release excludes product integrations, cloud sync, collaborative editing, executable third-party plugins and remote desktop services. Future extensions include group transfers, movable linked dividers outside templates, per-axis pinned dimensions, named device profiles and optional host-specific display selection.
