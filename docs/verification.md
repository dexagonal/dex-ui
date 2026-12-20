# Dex Panels verification

**Private build 0.1.0 · 20 December 2026**

The checks below ran against the standalone libraries and examples. Signal Lab uses a shared signal model, a notes editor and five panels. Scratchpad uses three plain DOM views. Neither requires accounts, services or product data. The [specification](panels.md) describes the intended contract. This report separates the checks run so far from the remaining release work.

## Results

[The GitHub run for `51bf869`](https://github.com/dexagonal/dex-ui/actions/runs/50565697235) passed all four jobs. A separate clean checkout passed the workspace tests, lint, web builds, standalone packaging, browser tests, Android build and iOS Simulator build. The checkout stayed clean after the builds.

| Surface | Evidence |
| --- | --- |
| Rust | 15 tests across the workspace, including 11 core contract tests. Formatting, Clippy with warnings denied and the packaged headless crate passed. |
| TypeScript | 13 tests passed. Both engines consume identical command traces, compare errors and layouts, and check projected pixel rectangles. Invalid documents, stale revisions, partial removals, history and per-operation locks have dedicated cases. |
| Browser | Playwright passed 44 checks across Chromium, WebKit and Firefox. Four combinations are explicitly skipped. Driving a touch drag and capturing a real native drag payload across browser windows require Chromium's DevTools protocol in this harness. |
| Multi-window web | The tests use real pop-ups. They move live views between main and secondary windows and from one secondary window to another. They test a blocked popup, undo, focus, recovery and notes. Fifty additional open, edit and close cycles kept the same Preview DOM node and text. |
| Title bars | The empty bar moves the active tab. The blank bar of a float moves its frame. Buttons retain their click actions. The three browser engines exercised the blank-bar path. A separate Chrome check on each offline file verified one visible custom label and a transparent 1 × 1 native drag image. |
| Desktop | A macOS run used GPUI's input dispatch on real rendered windows. It exercised the signal picker, a slider, divider resizing, keyboard undo, a title drag, a float, a new window, a transfer between two detached windows and recovery of a draft after closing. The local arm64 application passed signature verification after extraction. |
| SwiftUI | Seven Swift package tests passed. Five XCUITests passed on each of iOS 18.5 iPhone SE, iOS 26.4 iPhone 17 Pro, and iOS 27 iPhone and iPad simulators. Tests include title drags, keyboard undo, hardware settings shortcut, permissions, a linked signal, Notes and tablet floating operations. Phone and tablet branches exercise different cases. |
| Compose | One local snapping test and six instrumentation tests passed. The instrumentation suite ran on an API 35 arm64 emulator at phone and tablet sizes and against the AAR in a separate Gradle app. Both ABIs in the APK and AAR passed 16 KiB ELF checks. The APK passed zip alignment and signature checks. |
| Packaging | The web tarballs installed into a temporary TypeScript and React consumer. A clean project imported the zipped Swift package and passed all five iPhone UI tests. The showcase also built against a standalone AAR. The TypeScript, Rust, GPUI, Swift and Kotlin examples in the [guide](integration.md) were compiled. |

## Measurements

Local host with Apple M4 Max and 64 GB of memory, macOS 26.6.2. These are individual runs and will vary with load.

| Measurement | Median | p95 | p99 |
| --- | ---: | ---: | ---: |
| TypeScript projection and hit test, 32 panels | 22.9 µs | 66.7 µs | 234.0 µs |
| Rust release projection and hit test, 32 panels | 17.3 µs | 18.1 µs | 26.2 µs |
| Chromium input dispatch to next animation callback | 16.7 ms | 17.5 ms | 17.6 ms |

Each engine handled 10,000 varying-width projections of a balanced split tree with hit testing. Both were below the 2 ms p95 geometry budget. The browser test drove a live Frequency slider at 1440 × 900 in headless Chromium 161.0.8219.4 and recorded 120 intervals after warm-up. It measures the delay until a JavaScript frame callback. It excludes device input latency and display presentation. These numbers establish neither a sustained frame rate nor a speed advantage over another mobile framework.

| Web build | Minified bytes | Gzip bytes |
| --- | ---: | ---: |
| Headless TypeScript | 10,512 | 4,361 |
| DOM including engine | 41,262 | 14,728 |
| React binding including DOM and engine | 41,917 | 15,026 |
| Separate stylesheet | 10,258 | 2,938 |

Use the row for the chosen adapter plus the stylesheet. The React path totals 17,964 bytes compressed, about 17.5 KiB against the 30 KiB budget. Production bundles exclude the app, React and React DOM. The [measurement script](../scripts/size.mjs) fails if the complete binding exceeds the budget.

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
cargo clippy --locked --workspace --all-targets --all-features -- -D warnings
mkdir -p dist/frames
DEX_SMOKE="$PWD/dist/frames" cargo run --locked -p dex-showcase --features smoke
```

The smoke run needs a graphical desktop with room for multiple windows. It opens and closes showcase windows, saves rendered frames under `DEX_SMOKE` and uses an isolated model. The regular example saves preferences locally. Avoid running automation against a user's workspace.

### Web

```sh
npm ci
npm run build
npm test
npm run size
npm run bench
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

Use an isolated test device or emulator. The showcase instrumentation starts each test with a separate demo profile. Run on a compact device and a tablet. The local run used 1080 × 2400 at 420 dpi and 1800 × 2400 at 300 dpi.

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

- The [CI workflow](../.github/workflows/checks.yml) checks Rust, web, the Android build and local unit tests, Swift package and iPhone interactions, plus a desktop compile. Android instrumentation, iPad and native desktop window tests currently run locally.
- Browser pop-ups must be permitted. Browsers and window managers decide where a window opens. Test physical transfers across mixed-DPI displays, display removal, touch hardware, different keyboard layouts and browser-specific pop-up restrictions before promising support. Direct cross-window dragging is tested on Chromium and macOS GPUI. The destination menu remains available.
- The GPUI build ran on Apple silicon. Linux and Windows desktop runtime behavior remains unverified. The macOS app has a local ad hoc signature and no notarization. The iOS device target compiled unsigned. The iOS archive is for arm64 Simulator only. Android's APK is debug signed.
- Mobile renders in one scene per store. Test memory pressure, lifecycle changes, accessibility tools, dynamic type, low-end devices, real keyboards and sustained frame times on physical devices before a public release. The Android emulator used a resized display for the tablet run.
- Review licensing, notices, public names, support policy and versioning before publishing. Private flags remain in place. No production service, package registry release or signing identity is required to exercise these examples.
