// RETIRED (kit-merge-1-4-p3-2212): the narrow crawl of this folder folded into the width loop of the kit (../../widths.ts,
// ../../RUN.md «The width loop»); its specs are gone. This file stays only while scripts/lib/standSites.mjs names it.
import { defineConfig } from '@playwright/test';
import { standHosts } from '../../../../../scripts/lib/stagingVmDeploy.mjs';
import '../../kitFetch.ts';
import { requireConfigStand } from '../../../standEnvGuard.ts';

// pass-1-4-b7-narrow: Chromium only, the viewport is set per width by crawl.ts (P14_W). See RUN.md.
requireConfigStand('process');
export default defineConfig({
  testDir: '.', testMatch: process.env.SPEC || 'crawl.ts', fullyParallel: false, workers: 1, reporter: [['list']],
  use: { baseURL: process.env.PLAYWRIGHT_BASE_URL ?? standHosts(process.env).front, actionTimeout: 8_000, navigationTimeout: 60_000 },
  projects: [{ name: 'chrome', use: { browserName: 'chromium' } }],
});
