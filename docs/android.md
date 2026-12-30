# Android app

`android/` is a [Trusted Web Activity](https://developer.android.com/develop/ui/views/layout/webapps/trusted-web-activities): a native shell that opens the production site full screen in Chrome, plus a 拾い語 item in other apps' text-selection menu. It shares Chrome's cookies, so it shares its sign-in. Slice doc: [r21.md](product/slices/r21.md). It is distributed as an APK on GitHub Releases, not on Google Play.

- `ProcessTextActivity` receives `ACTION_PROCESS_TEXT` and opens `/?q=<text>&from=select` in `ShellActivity`. The host is fixed at build time; only `q` comes from the other app.
- `from=select` makes the home page run a normal, counted lookup. The page then removes it from the URL, so a reload is an uncounted replay.
- `public/.well-known/assetlinks.json` lets Chrome hide the address bar. It must be public, so `src/proxy.ts` skips it.

Three values must never change once the app is installed: the application ID, the signing key, and the site's host. A new ID is a different app. A new key cannot update an installed app. A new host needs a new APK.

## Signing key, once

Needs `gh` signed in with access to the repo's secrets.

```bash
./scripts/android-signing-setup.sh
```

It writes the key and password to `~/hiroigo-android-signing/`, saves them as the GitHub secrets `ANDROID_KEYSTORE_BASE64` and `ANDROID_KEYSTORE_PASSWORD`, and puts the public fingerprint in `assetlinks.json`. Back up the folder; GitHub does not show a secret again. Commit and push the changed `assetlinks.json`, and wait for the deploy.

## Release

Actions → **Android APK** → **Run workflow**. It runs the unit tests, builds, checks the certificate against `assetlinks.json`, and publishes `hiroigo-1.0.<run number>.apk`. The workflow has to be on `main` before GitHub offers the button. A website change does not need a new APK.

If the address bar shows, Chrome could not verify the site. Check that `https://hiroigo.parkerhiphop027.workers.dev/.well-known/assetlinks.json` returns the fingerprint, then clear the app's data or reinstall it.

## Local build

Needs JDK 17 or later and the Android SDK (platform 36), with `ANDROID_HOME` set.

```bash
cd android
./gradlew testReleaseUnitTest assembleDebug
```

A debug build is signed with a different key, so it shows the address bar.
