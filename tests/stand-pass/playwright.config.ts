import { defineConfig } from '@playwright/test';
import { standHosts } from '../../scripts/lib/stagingVmDeploy.mjs';
import { ANDROID_USE } from './kit';
import './release/eye.ts'; // the recorder of every step, off with no KIT_EYE
import { requireConfigStand } from './standEnvGuard.ts';

// The stand-pass walks (test-speed-2411 part 1): one worker, long walks, a fake camera. Run one walk by its file:
//   npx playwright test -c tests/stand-pass/playwright.config.ts --project web ntwalk-p77.spec.ts
// Accounts and evidence: tests/stand-pass/standPass.ts. baseURL: PLAYWRIGHT_BASE_URL, or the stand by the switch.
// Two targets, one spec code (kit-android-target-2112, tests/stand-pass/kit.ts): project «web» walks a desktop browser page,
// project «android» the app WebView of the device (ANDROID_SERIAL; adb forward + connectOverCDP, android.ts openWebView).
// Name the project: with none, both run, and the android one skips each walk with its reason on a box with no device.
// Shards, a fresh studio each, and the full kit on one emulator: node scripts/screen-cases-android.mjs kit (--help).
requireConfigStand('process');
export default defineConfig({
  testDir: '.',
  testMatch: 'ntwalk-*.spec.ts',
  fullyParallel: false,
  workers: 1,
  timeout: 5_400_000,
  expect: { timeout: 20_000 },
  reporter: [['list']],
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? standHosts(process.env).front,
    actionTimeout: 30_000,
    navigationTimeout: 60_000,
    permissions: ['camera'],
    launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] },
  },
  projects: [
    { name: 'web' },
    { name: 'android', use: ANDROID_USE },
  ],
});
