# أذكار الصباح والمساء — Adhkar (Android build)

تطبيق أذكار الصباح والمساء (عدّاد بالضغط، شعلة مواظبة، تنبيه الفجر والعصر). هذا الريبو يبني ملف APK تلقائيًا على GitHub.

Morning & evening adhkar app. This repository builds the Android APK with GitHub Actions.

## البناء | Build
1. `Settings → Secrets and variables → Actions → New repository secret`
   - Name: `ADHKAR_KEY_PASSWORD` — Value: a long password (16+ characters). Keep it safe: it protects the signing key.
2. `Actions → Build Adhkar APK → Run workflow`
3. When it turns green, download `Adhkar-V5.0.apk` from **Releases**.

The signing key is created on the first run and stored **encrypted** (`signing/adhkar-release.p12.enc`).
Without the password it is useless; with it, every later build is signed with the same key, so updates install over the old version.

## الملفات | Files
| File | Purpose |
|---|---|
| `index.html` | the app |
| `integrity.json` | size and checksum of the approved `index.html` |
| `manifest.webmanifest`, `adhkar-icon-*.png` | web manifest and icons |
| `package.json`, `capacitor.config.json` | Capacitor setup |
| `prepare-web.mjs` | builds the `www` folder and bundles the Arabic font |
| `setup.mjs` | permissions, version and black system bars for the Android project |
| `make-android-assets.py` | launcher icons, status-bar icon and notification pictures |
| `.github/workflows/build-apk.yml` | the build recipe |
