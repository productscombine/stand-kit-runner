import { defineConfig } from '@playwright/test';
import '../kitFetch.ts';
import { requireConfigStand } from '../../standEnvGuard.ts';
// pass-1-4-b7-full-apk: specs drive the APK's WebView over CDP (android.ts); one worker, one file at a time (SPEC=<file>).
requireConfigStand('file');
export default defineConfig({ testDir: '.', testMatch: process.env.SPEC || 'passFlows.ts', fullyParallel: false, workers: 1, timeout: 1_800_000, expect: { timeout: 20_000 }, reporter: [['list']], outputDir: process.env.PASS_PW_OUT || '../../../../test-results/pw-release-apk', use: { actionTimeout: 30_000, navigationTimeout: 60_000 } });
