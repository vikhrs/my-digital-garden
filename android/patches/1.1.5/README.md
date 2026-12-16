# ArevChat 1.1.5 Android candidate

Android wrapper changes based on the 1.1.3 Android build, not web deployment. Apply both patches to the Android Gradle project root. They avoid false sent status, reduce offer/answer ICE sequencing latency, send decline through the signed push and normal relay, preserve the system notification fallback for incoming calls, and remove the ArevChat-branded WebView startup overlay without exposing the old login screen.

The 1.1.4 server scheduling pilot and existing admin export are unchanged. Standard approval for full-screen alerts and lockscreen behavior remain controlled by Android. This candidate needs two physical-device checks before release: Android 17 lockscreen, foreground and background reject, caller network latency, and ordinary message delivery offline/online. No TURN service was configured by this patch.
