# Third-party notices

The [MIT license](LICENSE) covers the original Dex UI code and examples. Third-party projects retain their own licenses.

## Files in this repository

The Gradle wrapper in `android/gradlew`, `android/gradlew.bat` and `android/gradle/wrapper/gradle-wrapper.jar` comes from Gradle 8.13. The original authors license the wrapper under [Apache 2.0](licenses/Gradle-wrapper.txt). The scripts contain their copyright notices and the JAR includes the license under `META-INF/LICENSE`.

## Build and runtime dependencies

- The TypeScript engine and browser renderer use no external runtime dependencies. The optional React adapter expects React and React DOM from the host. The web showcase uses [React](https://github.com/facebook/react/blob/main/LICENSE). See [package-lock.json](package-lock.json) for versions and license identifiers.
- The Rust engine uses [Serde](https://github.com/serde-rs/serde). The desktop renderer uses [GPUI](https://github.com/zed-industries/gpui) and [unicode-segmentation](https://github.com/unicode-rs/unicode-segmentation) for tab labels. The desktop example also uses [GPUI Component](https://github.com/longbridge/gpui-kit). The optional desktop shader feature uses wgpu, pollster and image. [Cargo.lock](Cargo.lock) pins Rust dependencies. Run `cargo metadata --locked --format-version 1` for their declared licenses and manifests.
- The mobile bindings use the Rust core. Android uses JNI and [AndroidX](https://github.com/androidx/androidx), including Jetpack Compose. Run `./gradlew :panels:dependencies --configuration releaseRuntimeClasspath` inside `android` to inspect the Android dependency graph. The Swift package uses Apple system frameworks.

When distributing a compiled app, include notices for the dependencies in that build. The set differs across platforms.
