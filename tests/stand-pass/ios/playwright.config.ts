import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';
import { IOS_USE } from '../kit';
import '../release/eye.ts'; // the recorder of every step, off with no KIT_EYE
import { requireConfigStand } from '../standEnvGuard.ts';

// The iOS target of the kit (kit-ios-target-2112): the SAME spec files as tests/stand-pass/playwright.config.ts, one project
// «ios» whose `app` is the iOS app WebView of a simulator through the shim (page.ts over Appium XCUITest, appium.ts), set
// by the kit's IOS_USE (tests/stand-pass/kit.ts, the ios fixture beside the web one and ANDROID_USE). Run by
// scripts/screen-cases-ios.mjs (shards, a fresh studio each, --udid); by hand, one spec:
//   IOS_UDID=<udid> npx playwright test -c tests/stand-pass/ios/playwright.config.ts --project=ios ntwalk-set-bay-list.spec.ts
// A spec takes `app` from the kit (tests/stand-pass/kit.ts, kit-android-target-2112); a spec that still asks for the
// browser `page` fails at the launch (NO_DESKTOP_BROWSER), never walked on a desktop browser under the ios name.
const HERE = path.dirname(fileURLToPath(import.meta.url));

requireConfigStand('process');
export default defineConfig({
  testDir: path.resolve(HERE, '..'),
  testMatch: 'ntwalk-*.spec.ts',
  fullyParallel: false,
  workers: 1,
  timeout: 5_400_000,
  reporter: [['list']],
  projects: [{ name: 'ios', use: IOS_USE }],
});
