import { defineConfig, devices } from '@playwright/test';
import { standHosts } from '../../../../scripts/lib/stagingVmDeploy.mjs';
import { phoneUA } from './standEnv.ts';
import '../kitFetch.ts';
import { requireConfigStand } from '../../standEnvGuard.ts';

// release pass, web: chrome = bundled Chromium 375x812 with a fake camera; webkit = Playwright WebKit,
// iPhone 15 profile. SPEC picks the file: passDocs.ts (default), passCrawl.ts, passWrite.ts. See RUN.md.
requireConfigStand('file');
export default defineConfig({
  testDir: '.', testMatch: process.env.SPEC || 'passDocs.ts', fullyParallel: false, workers: 1,
  timeout: 2_400_000, expect: { timeout: 20_000 }, reporter: [['list']],
  use: { baseURL: process.env.PLAYWRIGHT_BASE_URL ?? standHosts(process.env).front, locale: 'ru-RU', timezoneId: 'Europe/Moscow', actionTimeout: 30_000, navigationTimeout: 60_000 },
  projects: [
    { name: 'chrome', use: { ...devices['Desktop Chrome'], viewport: { width: 375, height: 812 }, permissions: ['camera'], launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] } } },
    { name: 'webkit', use: { ...devices['iPhone 15'], ...phoneUA('webkit') } },
  ],
});
