# <picture><source media="(prefers-reduced-motion: no-preference)" srcset="docs/images/dex-ui.svg"><img src="docs/images/dex-ui-static.svg" width="34" height="34" alt="Dex UI logo" align="absmiddle"></picture> Dex UI

[Website](https://ui.dexagonal.com/) · [Playground](https://ui.dexagonal.com/playground/) · [Documentation](https://ui.dexagonal.com/docs/) · [MIT license](LICENSE)

**Dex Panels** lets people arrange live views in tabs, split panes, floating panels and separate windows. Apps supply the content and decide which actions each panel allows. Phones show a switcher without overwriting the desktop layout.

[Amaretto Software Labs](https://amarettosoftware.com/) builds Dex UI and [Cobalt Code](https://cobaltcode.ai/).

[Specification](docs/panels.md) · [Implementation plan](docs/plan.md) · [Integration guide](docs/integration.md) · [Customisation and materials](docs/appearance.md) · [Test results and limits](docs/verification.md)

![Signal Lab on the web with five linked panels](docs/images/signal-lab.png)

## Try Signal Lab

Clone the repository and run the web example with Node.js 22.12 or later and npm.

```sh
git clone https://github.com/dexagonal/dex-ui.git
cd dex-ui
npm ci
npm run dev
```

Open the URL Vite prints. To run offline, use `npm run standalone` and open `dist/Signal Lab.html` or `dist/Scratchpad.html`. Scratchpad demonstrates the same library with plain JavaScript. It keeps text in memory until you close or reload the page.

1. Choose **Copper wire**. Drag the blank part of the Scope title bar onto Controls. The centre stacks panels, the edges split them, and dropping beside a tab changes the tab order.
2. Drag the Scope tab or its title bar past the window edge. Release over the desktop to open a new window, or over another Dex window to dock there. Press **Esc** to cancel. Try it with a draft in Notes, then close the new window to bring the draft back. Allow pop-ups in the browser.
3. Choose **Float panel** from the panel menu. Drag the title bar to reposition the float, the corner to resize it, or the tab to dock it. Hold **Shift** and double-click a divider to centre it. The Grid preset links dividers.
4. Hold **⌥⇧** (Option and Shift) on Mac or **Alt + Shift** on Windows. Press **↓** to focus the next visible pane or **↑** for the previous one. Try it from Scope. Focus moves to Spectrum, then Controls. Select Notes in place of Spectrum and repeat. Notes stays selected.
5. Use the same modifiers with **P** to open panel options or **K** to edit shortcuts. Navigate the menu with **↑** and **↓**, choose a command with **Enter** or **Space**, and press **Esc** to return. Use **M** with the modifiers to move the panel itself.
6. Under **Panel permissions**, turn off **Drag outside to open a window** to keep manual extraction and dragging between existing windows. Turn off **Move between windows** to pin the panel to its window.
7. On a phone, select another panel in the bottom switcher. Drag the title bar onto a switcher item to change the local order. Use the panel menu to open a second view in a sheet. Larger tablets can show the full dock.

## Collapse a group or preview a tab

Choose **Collapsed** in the web example. Scope fills the workspace. Controls and Library sit on the right, and Spectrum and Notes sit along the bottom. Choose **Icons only**, set **On hover** to **Overlay** and leave **On click** set to **Expand**. Hover over Notes to edit a draft without shrinking Scope. Click the Notes tab or choose **Pin open** to dock it again.

Open the panel menu and choose **Collapse group**, double-click an adjacent divider, or press **⌥⇧H** on Mac or **Alt + Shift + H** on Windows and Linux. The expand button restores the previous tab and split ratio. Try **Aurora** in the native examples to open overlays by tapping an icon on a wide layout.

Apps can [configure collapsed tabs and their actions](docs/integration.md#collapse-and-preview-groups) for a workspace, a group or a single panel.

## Open another view

Open **Notes** in Signal Lab and choose **Split right**. In the new pane, choose **Split below** or **Clone as tab**. Type in one editor and watch the same note update in the others. **Close copy** removes just that view. In **Panel permissions**, you can allow splits while disabling tab clones, or the reverse.

```ts
import { PanelStore, stack, workspace } from '@dexagonal/panels'

const store = new PanelStore(workspace(stack('notes')), {
  notes: { split: true, clone: true },
})
const right = store.split('notes', 'x')
const below = store.split(right, 'y')
const tab = store.clone(below)
store.closeCopy(tab)
```

Both permissions default to off. Enable them for panels whose content can appear in more than one place. Dex Panels owns the view IDs and layout history. Your app decides which data to share. See [view state and permissions](docs/integration.md#split-and-clone-panels) for DOM, React, GPUI, SwiftUI and Compose.

## Change how panels look

Choose **Use Aurora panels** from the palette button in the browser or on mobile. On the desktop, open **Layout** and choose the same preset. The example changes the frame, grip, tabs and materials while keeping the open panels and their data. Switch to **Use Paper panels** to try square borders and a monospaced title. Light and dark mode work with either preset.

In the web showcase, open **Panel appearance** with the brush button. On a phone, choose **More actions** first. Try changing the Scope panel to glass, moving its tabs to the bottom and setting **Drag from** to **Grip only**. Use **Apply to all panels** to copy those choices to every panel or **Reset styles** to restore the current preset.

The [appearance guide](docs/appearance.md) shows how to style a workspace, override one group or panel, add native controls and use an optional shader background. The web example accepts `?appearance=aurora&edit` to open the editor directly. After `npm run standalone`, open `dist/Panel appearance.html` to try the same controls offline.

## Choose a library

| Target | Library | Runnable example |
| --- | --- | --- |
| Headless TypeScript | [@dexagonal/panels](packages/core) | [Contract tests](tests/core.test.mjs) |
| Plain browser DOM | [@dexagonal/panels-dom](packages/dom) | [Scratchpad](examples/vanilla) |
| React | [@dexagonal/panels-react](packages/react) | [Signal Lab for web](examples/web) |
| Headless Rust | [dex-panels](crates/dex-panels) | [Contract tests](crates/dex-panels/tests/contract.rs) |
| Rust desktop | [dex-panels-gpui](crates/dex-panels-gpui) | [Signal Lab for GPUI](examples/desktop) |
| iOS and iPadOS | [DexPanels for SwiftUI](apple) | [Signal Lab for iOS](examples/ios) |
| Android | [Compose library](android/panels) | [Signal Lab for Android](android/showcase) |

The two engines read [the same JSON](fixtures/studio.json) and run shared [command traces](crates/dex-panels/tests/fixtures). Rust owns the layout rules on desktop, iOS and Android. SwiftUI and Compose own gestures, drawing and accessibility on mobile. Web uses TypeScript so a DOM application can ship without React or a WebAssembly loader.

## Native previews

<table>
<tr>
  <td width="46%"><img alt="Dragging Controls into a second GPUI window with an unsent note" src="docs/images/desktop-transfer.png"></td>
  <td width="21%"><img alt="SwiftUI single panel with the iPhone switcher" src="docs/images/iphone.png"></td>
  <td width="33%"><img alt="Compose multi-panel view on an Android tablet" src="docs/images/android-tablet.png"></td>
</tr>
<tr><td>macOS · Drop preview</td><td>iPhone · Scope</td><td>Android · Tablet dock</td></tr>
</table>

## Run native builds

Use stable Rust with Cargo, rustup and a native linker. Run these commands from the repository root. Choose the section for your platform.

### Windows and Linux

[Native desktop builds](https://github.com/dexagonal/dex-ui/actions/workflows/desktop.yml) run on Windows Server 2025 and Ubuntu 24.04 x64. Download the matching **signal-lab** artifact from a successful run. On Windows, unzip and launch the executable. On Linux, unzip, extract the tarball to preserve executable permissions and run `./dex-showcase` in a graphical session.

To build locally, use the MSVC Rust toolchain with the Windows SDK on Windows or the [Linux development packages](.github/workflows/desktop.yml) on Ubuntu. Run `cargo run --locked --release -p dex-showcase`.

For headless Linux tests, use a recent Mesa Vulkan software driver. On Debian 12 arm64 with Xvfb, Mesa 22.3.6 opened a blank window. The same executable rendered and passed the interaction tests with Mesa 25.0.7 from Debian backports.

### macOS

Install Xcode with the macOS SDK and Metal build tools. The desktop showcase uses GPUI. The packaging script creates a locally signed `dist/Signal Lab.app`.

```sh
cargo run --locked -p dex-showcase
# After quitting the app
scripts/macos-app.sh
```

### iOS 17 and later

Use an Apple silicon Mac with Xcode, Swift 6, the Metal toolchain and an iOS Simulator runtime. Check the shader compiler with `xcrun metal --version`. Build the binary dependency before opening the project. Choose an iPhone or iPad simulator in Xcode and run SignalLab.

```sh
rustup target add aarch64-apple-ios aarch64-apple-ios-sim
scripts/apple-core.sh
open examples/ios/SignalLab.xcodeproj
```

### Android 8 and later

Use a JDK 21 build host with `ANDROID_HOME` set and Android command-line tools on PATH. The Gradle wrapper builds the app. An ARM64 or x86-64 emulator or device is needed only for installation and device tests.

```sh
rustup target add aarch64-linux-android x86_64-linux-android
sdkmanager 'platforms;android-35' 'build-tools;35.0.0' 'ndk;27.3.13750724'
scripts/android-core.sh
cd android
./gradlew :showcase:assembleDebug :panels:assembleRelease
./gradlew :showcase:installDebug
```

## Check a change

```sh
cargo test --locked
npm run build
npm test
npx playwright install chromium webkit firefox
npm run e2e:all
```

The [verification guide](docs/verification.md) covers native UI tests, packaging and measurements. Browser and GPUI hosts support multiple windows. The native mobile hosts use one workspace per scene. Physical devices, physical mixed-DPI displays and Wayland sessions need separate validation.

## Distribution

Dex UI is available under the [MIT license](LICENSE). The 0.1.0 libraries build from source. Use `npm run pack:web` for the TypeScript, DOM and React tarballs. The [integration guide](docs/integration.md) covers Rust path dependencies, the Swift package, the Android AAR and their prerequisites. Registry publishing is disabled.

See [Contributing](CONTRIBUTING.md) to run checks for a change and [Third-party notices](THIRD_PARTY_NOTICES.md) for the Gradle wrapper and runtime dependencies.
