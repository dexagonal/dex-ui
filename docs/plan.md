# Dex Panels implementation plan

**Delivery unit** An MIT-licensed monorepo containing reusable libraries and independently runnable examples. The [specification](panels.md) defines intended behavior. The [verification report](verification.md) records the subset exercised on each platform. The [integration guide](integration.md) explains how to consume the libraries.

## 1. Freeze a portable contract

- Register each source once. Give each new pane or tab a separate view ID, keep its source in the layout and check the source’s current split and clone permissions independently. Replay creation, removal, history and window transfers through both engines.
- Put the versioned window tree and representative workspaces in fixtures. Use a single 5-panel signal editor across web, desktop, iPhone, iPad and Android so changes are easy to compare. Include an unrelated headless example with no sample IDs.
- Build a pure Rust library for native platforms. Keep GPUI, SwiftUI, Android and product-specific types out. Use a small TypeScript equivalent for the web to avoid a WebAssembly loader and JSON calls during browser input. The cost is two implementations of the same rules. Gate changes on shared command traces and geometry checks.
- Define deterministic commands for focus, relative placement, floating frame updates, split adjustment, extraction, gather, loss recovery and whole-layout replacement. Test invalid and stale destinations before wiring input.
- Check every accepted transition for placement uniqueness, focus validity and valid minima. Check refusal for atomicity. Include deep nesting, empty main, final-tab removal, repeated cross-window transfer, inactive locked tabs and invalid persisted state.

Exit when both engines can load the same document, perform matching commands, agree on refusal codes and compute the same rounded edges.

## 2. Establish native mobile and keyboard contracts immediately

Mobile is a required consumer of the first contract. Do this before treating a desktop interaction as complete.

- Link the Rust core into a Swift package via a generated XCFramework and into a Kotlin library via JNI. Expose a small versioned request boundary. Encode IDs and preferred layout only on committed commands or when the layout constraints change. Keep live gesture feedback in native state.
- Render phone navigation, labelled actions and two-pane comparison in SwiftUI and Compose. Persist state through the host. Exercise safe area insets, orientation, a visible soft keyboard, separate per-device selection, touch reordering, a constrained divider and recovery from imported window layouts.
- Build native iOS and Android showcases with the same sample data as web. Test without a network or embedded browser. Include hardware keyboard access where the host supports it.
- Test a popup opened from a tab, a menu button and a text input. Verify the focused row, keyboard activation, disabled actions, Escape and remapping. Test pane traversal with an inactive tab, a float, a comparison and an extracted panel. Verify the receiving control has focus.
- Treat focus and accessibility as public interface concerns. Keep action IDs stable and messages replaceable. Validate the keymap independently of the view implementation.

Exit when a phone can switch views, edit a setting, see the change in another panel, change order and return to a wider layout without losing state. Verify with a simulator or emulator and distinguish that evidence from device measurements.

## 3. Deliver web libraries and the reference user experience

- Publishable source boundaries for headless TypeScript, a dependency-free DOM adapter and an optional React adapter. Keep React a peer. Ensure the adapter works in a clean external consumer, supports arbitrary view types and does not recreate a same-document component when its placement changes.
- Implement draggable tab grips, insertion lines, previews, keyboard placement, resize snapping, tab selection, floating, window menus, focus mode, per-panel permissions and undo. Apply theme tokens without prescribing application content styles.
- Coordinate actual same-origin browser windows from one document. Open before committing, handle blockers, support movement among satellites and reclaim on close. Do not copy app state into a drag payload. Test both direct commands and drag events.
- Capture eligible desktop pointer drags across the outer frame. Resolve existing windows before proposing extraction. Keep the final point, cancellation and popup permission in the same gesture.
- Use container measurements for adaptive layout. Include a phone switcher, a separate pair selection where space allows, tap alternatives and touch targets. Handle zoom and resize without persisting the temporary layout.
- Build Signal lab in React. Use real, linked controls and generated plots. Include a saved user setting, a live note, keyboard editor, window operations and a policy inspector. Make changes visible in all windows.

Exit when browser tests exercise two windows, input continuity, permissions, compact layout, themes, key conflicts, cancellation and restoration. Record bundle size and preview screenshots.

## 4. Deliver the native desktop adapter

- Build the GPUI adapter on the Rust library. Expose an application callback that renders each panel from a stable resource. Draw native controls and plots. No HTML renderer or privileged shell bridge.
- Own a workspace model shared between windows. Coordinate focus and commands centrally, retain window-local focus handles, and pass input events through the same policy layer. Use a destination list as the fallback where continuous drag cannot cross a host boundary.
- Resolve signed display coordinates in the GPUI host. Keep the grabbed title offset, allow local tear-off rules and clamp new frames to the chosen display’s work area.
- Add a runnable desktop example, package locally, and test the headless transaction and a real native window lifecycle. Include saved layouts and reflow at small sizes.
- Run desktop tests on the available Mac. Track Linux and Windows verification independently. Do not imply support based on a Cargo manifest alone.

Exit when the sample launches, modifies a signal, rearranges panels, creates a new native window, transfers content and recovers after closing it.

## 5. Add panel customisation to every renderer

- Resolve style rules at the app, workspace, group and panel levels. Keep the operating system's native controls and offer component callbacks for the header, tabs, grip, actions, menu, divider, drop indicator and panel surface.
- Use the same geometry for the header, tab insertion and drop targets. Apply drag and resize permissions even when an app replaces the controls.
- Share one background across panels in each window. Support tinted, frosted and app-drawn materials, shape-aware outlines and optional GPU effects. Keep solid colours and static artwork available when effects are disabled.
- Show the same presets on desktop, mobile and web. Give developers a [live editor](../examples/web/src/appearanceEditor.tsx) that calls the public React API.

Exit when a style change preserves a draft, window ownership, layout and keyboard access. Check reduced motion, reduced transparency, missing GPU support and cleanup after changing styles.

## 6. Verify the collection as a consumer

- Build packages in isolation. Inspect archive contents for paths, project data, secrets, cache files and development dependencies. Keep registry publishing separate from building local packages.
- Add CI jobs and local commands for the contract, web, native library, desktop and both mobile builds. Record exact versions of tools used for reproducibility. Test packaging as well as local workspace resolution.
- Measure 32-panel resize/geometry cost, compressed production size, retained views across moves and the cost of interactive rendering separately. Compare against budgets in the spec. Verify high-DPI visual output, pointer feedback and light and dark themes. Report missing hardware coverage honestly.
- Document installation, first workspace, configuration, troubleshooting, keyboard commands and limitations per platform. Preserve runnable builds and evidence outside version control.
- Include the MIT license in each library package. Verify registry ownership, dependency notices and platform support before a registry release.

## Failure cases to rehearse

| Scenario | Expected result |
| --- | --- |
| App cannot create a popup | Source panel remains active. Offer in-window placement. |
| Release over another Dex window | Preview and commit one transfer. Open no new host. |
| Release outside all windows | Open one host on release, reparent the panel and preserve its draft. Undo returns it. |
| Escape, lost capture, toolbar or resize handle | No new window. |
| Automatic extraction disabled | Keep manual extraction and dragging into existing windows available. |
| Destination closes during a drag | Reject a stale target. Recover its views once. |
| User disables dragging mid-session | A menu move still works unless movement is separately disabled. |
| Navigation drawer plus software keyboard | Focused view and dismissal remain reachable. |
| Screen becomes narrow during resize | Cancel the drag, project the committed layout, keep preferred proportions. |
| Future schema or missing view | Return a recoverable error and keep the original snapshot. |
| App loses a window with a pinned panel | Emergency recovery restores access without creating duplicates. |
| Expensive plot during drag | Keep the plot alive and move a lightweight preview. |

## Integrating an existing app

Map each view to a stable ID. Try the workspace in one screen first. Verify unsaved edits, live streams, slow updates and switching between compact and wide layouts. Keep account data, persistence and rollout decisions in the host app.
