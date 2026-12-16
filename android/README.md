# ArevChat Android 1.4.4 (1135)

Android Kotlin/WebView source for the shipped ArevChat messenger. The browser site in the repository root is independent of this Android project.

Use JDK 17, Android SDK 35 and Gradle 8.11.1. Restore the existing ArevChat Firebase client configuration as `app/google-services.json` on your own build machine. Keep service-account keys and Android signing files outside Git. Existing installs require the original signer to upgrade.

Build from this directory: `gradle :app:assembleRelease`. Supply the existing signer via `AREV_SIGNING_FILE` when building an upgrade.
