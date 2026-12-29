import { defineConfig } from '@playwright/test';
import '../kitFetch.ts';
import { requireConfigStand } from '../../standEnvGuard.ts';
// release/apk: specs drive the APK's WebView over CDP (android.ts); one worker, one file at a time (SPEC=<file>).
requireConfigStand('file');
export default defineConfig({ testDir: '.', testMatch: process.env.SPEC || 'passCrawl.ts', fullyParallel: false, workers: 1, timeout: 3_600_000, expect: { timeout: 20_000 }, reporter: [['list']], use: { actionTimeout: 30_000, navigationTimeout: 60_000 } });
