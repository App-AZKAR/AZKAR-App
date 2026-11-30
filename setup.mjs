// Adjusts the generated Android project (run after "npx cap add android").
// Safe to run many times: every change checks first whether it is already there.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const ANDROID = path.join(ROOT, 'android');
const APP = path.join(ANDROID, 'app');
const MAIN = path.join(APP, 'src', 'main');

const VERSION_CODE = 50;
const VERSION_NAME = '5.0';

const fail = (m) => { console.error('x ' + m); if (process.env.GITHUB_ACTIONS) console.log('::error::' + m); process.exit(1); };
const ok = (m) => console.log('v ' + m);
const warn = (m) => { console.log('! ' + m); if (process.env.GITHUB_ACTIONS) console.log('::warning::' + m); };

if (!fs.existsSync(APP)) fail('android/ folder not found - run "npx cap add android" first');
const read = (p) => fs.readFileSync(p, 'utf8');
const write = (p, s) => fs.writeFileSync(p, s, 'utf8');

// ---------- 1) permissions ----------
const manifestPath = path.join(MAIN, 'AndroidManifest.xml');
if (!fs.existsSync(manifestPath)) fail('AndroidManifest.xml not found');
let manifest = read(manifestPath);
const lines = [
  ['android.permission.POST_NOTIFICATIONS', '<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />'],
  ['android.permission.SCHEDULE_EXACT_ALARM', '<uses-permission android:name="android.permission.SCHEDULE_EXACT_ALARM" android:maxSdkVersion="32" />'],
  ['android.permission.USE_EXACT_ALARM', '<uses-permission android:name="android.permission.USE_EXACT_ALARM" />'],
  ['android.permission.RECEIVE_BOOT_COMPLETED', '<uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED" />'],
  ['android.permission.VIBRATE', '<uses-permission android:name="android.permission.VIBRATE" />'],
  ['android.permission.WAKE_LOCK', '<uses-permission android:name="android.permission.WAKE_LOCK" />'],
  ['android.permission.ACCESS_COARSE_LOCATION', '<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />'],
  ['android.permission.ACCESS_FINE_LOCATION', '<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />'],
  ['android.hardware.location.gps', '<uses-feature android:name="android.hardware.location.gps" android:required="false" />'],
  ['android.hardware.location', '<uses-feature android:name="android.hardware.location" android:required="false" />'],
];
const toAdd = lines.filter(([name]) => !manifest.includes(`android:name="${name}"`));
if (toAdd.length) {
  if (!manifest.includes('</manifest>')) fail('AndroidManifest.xml has no </manifest>');
  const block = toAdd.map(([, l]) => '    ' + l).join('\n');
  manifest = manifest.replace('</manifest>', () => `\n${block}\n</manifest>`);
  write(manifestPath, manifest);
}
ok(`permissions: ${toAdd.length} added, ${lines.length - toAdd.length} already there`);

// ---------- 2) version ----------
const gradlePath = path.join(APP, 'build.gradle');
if (!fs.existsSync(gradlePath)) fail('app/build.gradle not found');
let gradle = read(gradlePath);
if (!/versionCode\s*=?\s*\d+/.test(gradle) || !/versionName\s*=?\s*"[^"]*"/.test(gradle)) {
  fail('could not find versionCode / versionName in app/build.gradle');
}
gradle = gradle
  .replace(/versionCode\s*=?\s*\d+/, `versionCode ${VERSION_CODE}`)
  .replace(/versionName\s*=?\s*"[^"]*"/, `versionName "${VERSION_NAME}"`);
write(gradlePath, gradle);
ok(`version set to ${VERSION_NAME} (code ${VERSION_CODE})`);

// ---------- 3) themes: black bars and black launch screen ----------
const stylesPath = path.join(MAIN, 'res', 'values', 'styles.xml');
if (!fs.existsSync(stylesPath)) {
  warn('styles.xml not found - skipping system-bar and launch-screen colours');
} else {
  let styles = read(stylesPath);
  const blockRe = (name) => new RegExp(`<style\\s+name="${name.replace(/\./g, '\\.')}"[^>]*>[\\s\\S]*?</style>`);
  const addItems = (block, items) => {
    let out = block;
    for (const [key, value] of items) {
      const itemRe = new RegExp(`<item\\s+name="${key}"[^>]*>[^<]*</item>`);
      if (itemRe.test(out)) out = out.replace(itemRe, `<item name="${key}">${value}</item>`);
      else out = out.replace('</style>', () => `    <item name="${key}">${value}</item>\n    </style>`);
    }
    return out;
  };

  const bars = styles.match(blockRe('AppTheme.NoActionBar'));
  if (bars) {
    const next = addItems(bars[0], [
      ['android:statusBarColor', '@android:color/black'],
      ['android:navigationBarColor', '@android:color/black'],
      ['android:windowLightStatusBar', 'false'],
      ['android:windowLightNavigationBar', 'false'],
    ]);
    styles = styles.replace(bars[0], () => next);
    ok('system bars set to black with light icons');
  } else warn('theme AppTheme.NoActionBar not found - system bars left as they are');

  const launch = styles.match(blockRe('AppTheme.NoActionBarLaunch'));
  if (launch) {
    const items = [['android:background', '@android:color/black']];
    if (/parent="Theme\.SplashScreen"/.test(launch[0])) {
      items.push(['windowSplashScreenBackground', '@android:color/black']);
      items.push(['windowSplashScreenAnimatedIcon', '@android:color/transparent']);
    }
    const next = addItems(launch[0], items);
    styles = styles.replace(launch[0], () => next);
    ok('launch screen set to plain black');
  } else warn('theme AppTheme.NoActionBarLaunch not found - launch screen left as it is');
  write(stylesPath, styles);
}

console.log('Android project is configured.');
