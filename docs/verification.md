# Dex Panels verification

**Version 0.1.0**

The checks below ran against the standalone libraries and examples. Signal Lab uses a shared signal model, a notes editor and five panels. Scratchpad uses three plain DOM views. Neither requires accounts, services or product data. The [specification](panels.md) describes the intended contract. This report separates the checks run so far from the remaining release work.

## Collapsed groups, panel outlines and header separators on 24 December 2026

The [shared fixture](../crates/dex-panels/tests/fixtures/collapse.json) checks Rust and TypeScript against the same commands and geometry. Tests cover side and row strips, nested splits, saved selection and ratios, linked dividers, changed permissions, constrained space and undo/redo. A separate local comparison ran 10,000 generated commands through TypeScript and the Rust mobile API. The layouts, projected geometry and error results matched.

| Target | Local verification |
| --- | --- |
| Web | On each of macOS and Linux, 33 unit tests and 315 browser tests passed with nine platform-specific skips. Chromium, WebKit and Firefox covered separator settings, both strip orientations, touch targets, graphemes in icon fallbacks and moving an open preview between windows. Pixel checks covered rounded corners with CSS lengths during a live theme change, resizing and viewport changes. |
| Packaging | The three npm archives compiled in a separate consumer using `HeaderSeparator`, collapse, expand and a clipped shader. React with the DOM renderer, core and CSS measured 30,714 bytes gzip against a 30 KiB budget. The optional materials entry point measured 3,065 bytes gzip. The Rust engine package built and passed Cargo verification. |
| Rust and desktop | 34 workspace tests and two Metal shader checks passed. Clippy passed with warnings denied, including the GPUI build without default features. The macOS test sampled the rendered corners with the shader and glow enabled and checked custom and hidden separators in both header positions. Native interactions on macOS and Linux included switching between tabs with delayed previews. Windows x64 cross-compiled locally. The [desktop workflow](../.github/workflows/desktop.yml) runs the interaction suite on Windows. |
| SwiftUI | 16 package tests passed, including rapid hover changes and pixel checks for rounded and cut corners, both separator positions and hiding the line while focused. Nine UI tests passed on each of the iPhone and iPad simulators. |
| Compose | Six unit tests, lint and the release AAR build passed. All 19 instrumentation tests passed on each of the phone and tablet emulator layouts. Pixel checks covered the background and both separator positions. At maximum thickness the separator left the 48-dp title area intact. |

These runs used simulators and emulators for mobile. They do not measure physical device performance.

## Copy lifecycle checks on 24 December 2026

| Target | Result |
| --- | --- |
| DOM and React | The split and clone branch passed 25 unit tests and 198 browser tests with nine browser-specific skips. Undo releases a closed copy while keeping a registered panel mounted when the application temporarily hides it. |
| GPUI | On Linux ARM64, undoing the last close in a detached window reopened the copy with its Notes editor. Redo closed the window again and the original draft survived. |
| Compose | All 12 instrumentation tests passed on both phone and tablet emulator layouts, including closing a copy with a keyboard shortcut while dragging it. |

## Split and clone checks on 22 December 2026

The [copy trace](../crates/dex-panels/tests/fixtures/copies.json) runs the same 25 operations in Rust and TypeScript. Both engines check the resulting layouts, projections, focus and rejected commands against the same snapshots. Additional tests cover ID collisions, depth limits, policy changes, saved layouts and closing a copy in its own window.

| Target | Result |
| --- | --- |
| DOM and React | 25 unit tests and 195 browser tests passed. Nine browser-specific cases were skipped. All [copy tests](../tests/browser/copies.spec.mjs) passed in Chromium, Firefox and WebKit. A separate React app compiled using the three local packages. React, DOM, core and CSS together measured 27,893 bytes gzip. |
| GPUI | macOS and Linux on ARM64 passed the native interaction suite. It tears off a Notes copy, splits and clones it in the new window, closes every copy and checks the original draft and focus. Windows x64 release and test executables cross-compiled. Windows execution remains a CI check. |
| SwiftUI | 11 package tests passed. All seven UI tests passed on both iPhone and iPad simulators. A separate showcase built for an ARM64 device and simulator with the packaged Swift library. |
| Compose | All 11 instrumented tests passed on Android phone and tablet emulator layouts. A separate build using the release AAR passed the same 11 tests on the phone emulator. |

## Review and performance checks on 22 December 2026

The web renderer writes panel bounds together, measures the affected headers and then places the bodies. Selecting an already visible docked panel can reuse its controls. A material-only change also reuses controls when the layout has single tabs and uses the built-in controls. Changes to geometry, grouped tabs and custom parts still take the full rendering path.

[The appearance benchmark](../scripts/appearance-bench.mjs) compared `3387fd4` with `242ec54` on an Apple M4 Max using headless Chromium 161. Both checkouts ran the same script. Each configuration used a 1640 × 940 workspace and a balanced split tree. The following measurements use 16 glass panels with continuous corners, a 2 px border and a glow.

| Action | Layout passes per update, before → after | Mean time, before → after | p95, before → after |
| --- | ---: | ---: | ---: |
| Resize the outermost split | 17 → 2 | 5.068 → 3.213 ms | 7.1 → 4.4 ms |
| Resize an inner split | 16 → 2 | 3.489 → 0.600 ms | 4.6 → 1.0 ms |
| Focus a visible panel | 17 → 0 | 12.033 → 0.415 ms | 15.8 → 0.9 ms |
| Change material opacity | 17 → 0 | 11.908 → 1.583 ms | 16.2 → 2.0 ms |

Each value is the median of that statistic across five runs. Runs alternated between the two builds, reversing the order on successive pairs. Each case warmed up for 14 updates, followed by 120 resize samples or 60 focus or material samples. The script reads a panel rectangle on each update and counts layouts with Chromium’s performance metrics. Timings include JavaScript and synchronous layout. They exclude paint, composition and display latency.

On macOS, the GPUI renderer kept the foreground in the render cache while the animated background changed. A temporary counter in Signal Lab recorded **172 calls to the content factory before the change and zero afterward** during the same 2.08 seconds of idle animation. Consecutive Aurora images differed. The native smoke test also confirmed that changing the active tab still calls the custom renderer. The counter measures how often the app builds panel content. The GPU continues drawing the background.

| Check | Result |
| --- | --- |
| Browser | 21 unit tests and 177 Playwright cases passed. Nine browser-specific cases were skipped. Chromium and Firefox ran on macOS and WebKit ran on Linux. Tests cover a growing and shrinking pop-out, bottom title bars, focus after replacing a header, menu placement on a scrolling page and bringing a floating panel to the front during resize. |
| Packaging | A separate project installed all three npm tarballs. The React binding with DOM, core and CSS measured 27,133 bytes gzip against a 30 KiB budget. The optional shader and video entry point added 2,235 bytes gzip when included. React and React DOM come from the host. |
| Interaction | Fifty pop-out, edit and recovery cycles retained the same editor node and content. The Frequency slider took 16.7 ms at the median and 18.5 ms at p95 from input dispatch to the next animation callback over 120 samples. |
| Engines | The 32-panel projection and hit test took 117.0 µs at p95 in TypeScript and 39.8 µs in release Rust over 10,000 samples per engine. |
| Desktop | 26 Rust workspace tests passed with all features. Metal passed the shader image check and the separate GPU timing run. Clippy passed with warnings denied, including the GPUI build without shaders. The macOS interaction suite exercised cross-window dragging, tear-off placement, permissions, shortcuts, undo and draft recovery. |
| Linux | The arm64 release rendered under Xvfb on Debian 12 with Mesa 25.0.7. The release ran in an isolated profile. All 25 desktop and engine tests passed, along with the additional shader image check and the multi-window interaction suite. |
| Windows | The x64 cross-build included all 16 compiled Direct3D shader stages from the matching GPUI 0.3.0 build described below. A Windows runtime check is still pending. |
| SwiftUI | Ten package tests passed. The iOS 27 simulator passed six UI tests on each of an iPhone and an iPad. A separate consumer built the packaged library for an arm64 simulator and an unsigned arm64 device target. |
| Compose | Five unit tests passed. An API 35 emulator ran nine instrumentation tests at each of phone and tablet sizes. A separate Android app built against the release AAR. The debug APK passed signature and alignment checks. |

## Appearance checks before the review on 22 December 2026

The [appearance guide](appearance.md) uses the APIs exercised here. Signal Lab switches between Standard, Aurora and Paper. The web editor applies one panel’s settings to the whole workspace or updates a single panel in place.

| Surface | Local checks |
| --- | --- |
| TypeScript and React | 19 unit tests passed. A separate consumer installed all three tarballs and imported the optional materials entry point. The offline editor changed and reset a material. The editor fit eight viewport sizes from 320 × 568 to 1320 × 720, including landscape and portrait. |
| Browsers | Chromium and Firefox on macOS and WebKit on Linux passed 147 Playwright checks. Nine cases were skipped for browser-specific automation limitations. The suite covers custom React controls and context across windows, keyboard focus with replaced and hidden title bars, gesture permissions, clipped outlines, drag previews, reduced motion and resource cleanup. The custom fragment check compares rendered pixels when WebGL is available. It also checks the CSS fallback with invalid shader source. |
| Rust | 21 workspace tests passed with all features. The additional GPU test compared two frames and a blurred frame on Metal and Mesa. A separate test checks frame throttling during frequent repaints. Clippy passed with warnings denied, including the GPUI build without shaders. |
| GPUI | macOS exercised preset changes and tab selection on a bottom bar, then drag, tear-off, cross-window docking and draft recovery. GPUI clips child views to rectangles. Its shader filters sample the shared GPU background. |
| Linux | The arm64 release opened under Xvfb. Ubuntu 24.04 with Mesa 25.2.8 and Debian 12 with Mesa 25.0.7 both passed native interactions. Mesa 22.3.6 on Debian 12 passed the shader computation test but showed a blank desktop window. The same issue reproduced on the unchanged `7af0da6` build. Switching that test environment to Debian backports restored rendering. The release executable produced different consecutive Aurora frames and switched to Paper using the Layout menu. |
| Windows | The x64 release cross-compiled on macOS. The build used the compiled Direct3D shaders from the [previous Windows CI build](https://github.com/dexagonal/dex-ui/actions/runs/50642151848), with the identical locked GPUI renderer version and checksum. The executable contains all 16 shader stages, Aurora WGSL and a per-monitor DPI manifest. This revision still needs a native Windows run. |
| SwiftUI | Ten package tests passed. The iOS 27 iPhone and iPad simulators each passed six UI tests. A clean consumer built the zipped Swift package for a device and the simulator. The simulator app included the compiled Metal library and passed signature verification. The iPhone Duo simulator on iOS 27.1 passed the preset and panel menu check using that packaged library. |
| Compose | Three local unit tests passed. Android 11 and 12 phone emulators and an Android 15 emulator at phone and tablet sizes passed eight instrumentation tests per configuration. The previews exercised static tint, background blur and AGSL. Two appearance checks also passed in a separate app consuming the release AAR. Android lint, APK alignment and signature checks passed. |

Headless Chromium retained the original DOM node across 50 pop-outs, edits and recoveries. One Aurora canvas animated in the main window. Switching to Paper removed that canvas. The Frequency slider took 16.7 ms at the median and 18.2 ms at p95 from input dispatch to the next animation callback over 120 samples. This measures the default preset on the test host. It excludes device latency and display presentation.

The browser binding including React integration, DOM, the engine and CSS measured **25,894 bytes gzip** (25.3 KiB of the 30 KiB budget). The optional background helpers measured 1,952 bytes gzip separately. React and React DOM come from the host. The following table lists each entry point with its dependencies.

| Web build | Minified bytes | Gzip bytes |
| --- | ---: | ---: |
| Headless TypeScript | 10,512 | 4,361 |
| DOM including engine | 60,493 | 21,263 |
| React binding including DOM and engine | 62,944 | 22,217 |
| Separate stylesheet | 13,694 | 3,677 |
| Optional shader and video entry point | 3,947 | 1,952 |

## Baseline checks on 20 December 2026

[Dex Panels checks on GitHub](https://github.com/dexagonal/dex-ui/actions/workflows/checks.yml) cover the web, Rust core, Apple and Android builds. The [native desktop workflow](../.github/workflows/desktop.yml) runs Signal Lab on Windows and Linux. Local desktop checks also exercise real macOS windows.

| Surface | Evidence |
| --- | --- |
| Rust | 19 tests across the workspace, including 11 core contract tests. Formatting, Clippy with warnings denied and the packaged headless crate passed. |
| TypeScript | 17 tests passed. Both engines consume identical command traces, compare errors and layouts, and check projected pixel rectangles. Invalid documents, stale revisions, partial removals, history and per-operation locks have dedicated cases. |
| Browser | Playwright passed 114 checks across Chromium, WebKit and Firefox. Nine browser combinations were skipped. The touch and native drag instrumentation uses Chromium's DevTools protocol. Firefox automation cannot deliver a mouse release beyond its viewport, so a separate test supplies the final pointer event and checks cancellation, stale state and blocked extraction on all three engines. |
| Keyboard | All three engines tested keyboard moves, focus restoration, nearest-separator resizing, both navigation orders and live remapping across windows. A separate DOM consumer tested overlapping panel IDs in nested workspaces and app buttons with their own tab and menu attributes. With Windows and Mac platform identifiers, the same shortcut appeared as **Control + Shift + Space** and **⌃⇧Space** respectively in the editor and menu at widths of 320, 390, 768 and 1320 CSS pixels. A detached window displayed **Alt + Win + J** on Windows and **⌥⌘J** on Mac. These checks simulated Windows in browsers running on macOS. |
| Multi-window web | Chromium and WebKit opened real pop-ups after a title or tab drag, including a tab in an existing pop-up and a floating title. The tests cover docking after returning, Escape, resize, a blocked pop-up, preferences, undo and recovery. The headless cross-window test supplies separate screen origins for real windows. Fifty open, edit and close cycles kept the original Preview node. |
| Chrome on macOS | Both offline demos transferred foreground focus to a pop-up and back with the pane shortcuts. With visible browser windows and native screen coordinates, Scratchpad opened Preview at (1260, 225) and Editor at (1230, 690). Both grabbed points matched the release coordinates. The same live editor moved from main to a second window, to a third window, back to the second, and home. Both offline apps displayed a single drag label and preserved the original editor through extraction and recovery. |
| Desktop | GPUI dispatched input in native macOS windows. Keyboard tests covered menu selection, permissions, recording **⌃⇧Space**, targeted resize, traversal through raised floats and moving focus between windows. The grabbed point on Controls matched the release at (166, 415). The run covered keyboard extraction, disabled tear-off, Escape, a floating title, undo, two detached windows and draft recovery. Geometry tests cover displays left of and above the main display. The arm64 app passed signature verification after extraction. |
| Windows and Linux | [GitHub Actions](https://github.com/dexagonal/dex-ui/actions/runs/50642151848) ran 18 release tests on each OS and opened native windows. Both jobs verified menu and keyboard operations, drag across windows, tear-off placement, undo and draft recovery. Linux also opened the uninstrumented release in Xvfb, checked the rendered window and closed it with Ctrl + W. |
| SwiftUI | Eight Swift package tests passed. Five XCUITests passed on each of iOS 18.5 iPhone SE, iOS 26.4 iPhone 17 Pro, and iOS 27 iPhone and iPad simulators. Tests include title drags, keyboard undo, settings and pane shortcuts, side-by-side comparison, permissions, a linked signal, Notes and tablet floating operations. A separate iPad check verified the **⇧⌘** and **⌃⌥** options, assigned **⌃⇧Space** to Next pane in Settings, read the full label and used it to focus Spectrum. |
| Compose | One local snapping test and six instrumentation tests passed. Phone and tablet tests checked that switching panels moves keyboard focus to the selected tab. The tablet checks also exercised menu arrows, Escape, Enter and comparison order. The instrumentation suite ran on an API 35 arm64 emulator at phone and tablet sizes and against the AAR in a separate Gradle app. Both ABIs in the APK and AAR passed 16 KiB ELF checks. The APK passed zip alignment and signature checks. A separate check assigned **Ctrl + Shift + Space** at both sizes, then used it to focus Spectrum on the tablet. |
| Packaging | The web tarballs installed into a temporary TypeScript and React consumer. A clean project imported the zipped Swift package and passed all five iPhone UI tests. The showcase also built against a standalone AAR. The TypeScript, Rust, GPUI, Swift and Kotlin examples in the [guide](integration.md) were compiled. |

## Baseline measurements on 20 December 2026

Local host with Apple M4 Max and 64 GB of memory, macOS 26.6.2. These are individual runs and will vary with load.

| Measurement | Median | p95 | p99 |
| --- | ---: | ---: | ---: |
| TypeScript projection and hit test, 32 panels | 20.0 µs | 32.8 µs | 49.0 µs |
| Rust release projection and hit test, 32 panels | 17.2 µs | 17.9 µs | 20.0 µs |
| Chromium input dispatch to next animation callback | 16.7 ms | 17.3 ms | 17.5 ms |

Each engine handled 10,000 varying-width projections of a balanced split tree with hit testing. Both were below the 2 ms p95 geometry budget. The browser test drove a live Frequency slider at 1440 × 900 in headless Chromium 161.0.8219.4 and recorded 120 intervals after warm-up. It measures the delay until a JavaScript frame callback. It excludes device input latency and display presentation. These numbers establish neither a sustained frame rate nor a speed advantage over another mobile framework.

| Web build | Minified bytes | Gzip bytes |
| --- | ---: | ---: |
| Headless TypeScript | 10,512 | 4,361 |
| DOM including engine | 49,853 | 17,517 |
| React binding including DOM and engine | 50,508 | 17,833 |
| Separate stylesheet | 10,390 | 2,953 |

Use the row for the chosen adapter plus the stylesheet. The React path totals 20,786 bytes compressed, about 20.3 KiB against the 30 KiB budget. Production bundles exclude the app, React and React DOM. The [measurement script](../scripts/size.mjs) fails if the complete binding exceeds the budget.

## Reproduce the checks

Local tool versions were Node.js 26.5.0, npm 11.17.0, TypeScript 5.9.3, Playwright 1.66.1, Rust and Cargo 1.100.1, Xcode 27.3, JDK 21, Gradle 8.13, Android Gradle Plugin 8.11.1, Kotlin 2.2.21, Android SDK 35 and NDK 27.3.13750724. The checkout includes lockfiles and the Gradle wrapper. See [build prerequisites](../README.md#run-native-builds).

### Portable contract and desktop

```sh
cargo fmt --all --check
cargo test --locked
cargo package --locked -p dex-panels
cargo run --locked --release -p dex-panels --example bench

# On the desktop build host
cargo test --locked --workspace --all-features
# Run with Metal, Vulkan or Direct3D 12 available.
cargo test --locked -p dex-panels-gpui --features shaders shader_produces -- --ignored
cargo test --locked --release -p dex-panels-gpui --features shaders benchmark_backdrop -- --ignored --nocapture
cargo clippy --locked --workspace --all-targets --all-features -- -D warnings
mkdir -p dist/frames
DEX_SMOKE="$PWD/dist/frames" cargo run --locked -p dex-showcase --features smoke
```

The smoke run needs a graphical desktop with room for multiple windows. It opens and closes showcase windows, uses an isolated model and writes `passed.txt` under `DEX_SMOKE` only after the last assertion. macOS and Windows save GPUI frames there too. On Linux the workflow opens the packaged release on a private Xvfb display using Mesa software rendering, checks its X11 window for a nonblank frame and closes it with Ctrl + W. It then exercises the same interactions as the other platforms in the smoke build. The regular example saves preferences locally. Avoid running automation against a user's workspace.

### Web

```sh
npm ci
npm run build
npm test
npm run size
npm run bench
npm run bench:appearance
npm run pack:web
npm run standalone
npx playwright install chromium webkit firefox
npm run e2e:all
node scripts/browser-bench.mjs
```

Playwright starts a preview server on loopback port 49107. Use `DEX_URL` to point the tests at another local preview. The final script loads the standalone HTML files directly. The suite retains traces on failure.

### Apple

Choose a simulator ID from `xcrun simctl list devices available` and set `DEVICE_ID`. Run the showcase against both phone and tablet to exercise the two paths.

```sh
scripts/package-swift.sh
dest="platform=iOS Simulator,id=$DEVICE_ID"
(cd apple && xcodebuild -scheme DexPanels -destination "$dest" -parallel-testing-enabled NO test)
xcodebuild -project examples/ios/SignalLab.xcodeproj -scheme SignalLab \
  -destination "$dest" -parallel-testing-enabled NO test
xcodebuild -project examples/ios/SignalLab.xcodeproj -scheme SignalLab \
  -configuration Release -destination 'generic/platform=iOS' CODE_SIGNING_ALLOWED=NO build
```

The UI tests give the showcase an isolated defaults suite. They send Shift alone to connect the simulated keyboard before exercising a shortcut. On older simulators the first synthesized key could be consumed during setup. Each shortcut is sent once. Physical keyboard behavior remains a device check.

### Android

Use an isolated test device or emulator. The showcase instrumentation starts each test with a separate demo profile. Run on a compact device and a tablet. The appearance checks used 900 × 2000 at 360 dpi and 1920 × 1350 at 240 dpi.

```sh
scripts/android-core.sh
cd android
./gradlew :panels:testDebugUnitTest :panels:assembleRelease :panels:lintDebug \
  :showcase:lintDebug :showcase:assembleRelease :showcase:assembleDebug \
  :showcase:assembleDebugAndroidTest
./gradlew :showcase:connectedDebugAndroidTest
"$ANDROID_HOME/build-tools/35.0.0/zipalign" -c -P 16 4 showcase/build/outputs/apk/debug/showcase-debug.apk
```

## Remaining release checks

- The [CI workflow](../.github/workflows/checks.yml) checks Rust, web, the Android build and local unit tests, Swift package and iPhone interactions, plus a desktop compile. The separate desktop workflow runs for changes to native code, fixtures or that workflow and can also be started manually. It packages the regular release before enabling test support. Build downloads last 14 days and frame captures last seven. Android instrumentation, iPad and macOS window tests run locally.
- Browser pop-ups must be permitted. Browsers and window managers decide where a window opens. Test physical transfers across mixed-DPI displays, display removal, touch hardware, different keyboard layouts and browser-specific pop-up restrictions before promising support. Separate, visible windows were tested in Chrome and GPUI on macOS. Firefox still needs a manual outside-release check. The destination menu remains available.
- Hosted runners do not cover hardware GPU drivers, Wayland placement or physical multi-monitor transfers. The macOS app has a local ad hoc signature and no notarization. The iOS device target compiled unsigned. The iOS archive is for arm64 Simulator only. Android's APK is debug signed.
- Mobile renders in one scene per store. Test memory pressure, lifecycle changes, accessibility tools, dynamic type, low-end devices, real keyboards and sustained frame times on physical devices before a public release. The Android emulator used a resized display for the tablet run.
- Source is available under MIT. Registry publication is disabled. Check package ownership, third-party notices and versioning before distributing through registries.
