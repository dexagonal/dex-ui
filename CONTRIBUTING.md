# Contributing to Dex UI

Start with the [playground](https://ui.dexagonal.com/playground/) or run Signal Lab using the [README](README.md). For a bug report, include the platform, browser or OS version, steps, expected layout and actual result. Remove private data from screenshots and saved layouts.

## Change a panel behavior

1. Reproduce the behavior with a test. Put shared layout cases in [the contract fixtures](crates/dex-panels/tests/fixtures). Rust and TypeScript read the same traces.
2. Keep application state in the host. A panel ID must survive a move, a window close and a switch to compact mode.
3. Check keyboard access as well as dragging. Verify that disallowed actions leave the layout intact. For a renderer change, try both light and dark themes.
4. Include the test commands and platforms you ran in your pull request. Call out any platform you could not check.

## Run checks

For TypeScript and web changes, use Node.js 22.12 or later.

```sh
npm ci
npm test
npm run build
npm run pack:web
npm run size
npx playwright install chromium webkit firefox
npm run e2e:all
```

For the Rust engine and native bindings, use stable Rust.

```sh
cargo fmt --all --check
cargo test --locked
cargo clippy --locked --all-targets -- -D warnings
```

The [verification guide](docs/verification.md) covers desktop, iOS and Android toolchains and device tests. The two desktop CI jobs exercise real windows on Windows and Linux.

Dex UI contributions use the [MIT license](LICENSE). Keep third-party notices with any third-party code or assets you add.
