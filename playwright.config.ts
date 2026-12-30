import { defineConfig, devices } from '@playwright/test';

const deployedBaseURL =
	process.env.PLAYWRIGHT_BASE_URL || process.env.ORISO_APP_BASE_URL;
const runsBaselineOnly = process.argv.some((arg) =>
	arg.includes('registration-baseline.smoke.spec.ts')
);
const shouldStartLocalWebServer = !deployedBaseURL && !runsBaselineOnly;

// Public routes need a reachable backend. Set PLAYWRIGHT_BASE_URL or use
// the local dev server. The registration baseline starts no server.
export default defineConfig({
	testDir: './playwright',
	timeout: 30_000,
	expect: { timeout: 10_000 },
	fullyParallel: true,
	retries: process.env.CI ? 1 : 0,
	workers: process.env.CI ? 1 : undefined,
	reporter: process.env.CI ? [['github'], ['list']] : 'list',
	use: {
		baseURL: deployedBaseURL || 'http://localhost:9001',
		trace: 'on-first-retry'
	},
	projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
	...(shouldStartLocalWebServer
		? {
				webServer: {
					command:
						'cross-env BROWSER=none PORT=9001 WDS_SOCKET_PORT=9001 FAST_REFRESH=false npm run dev',
					url: 'http://localhost:9001',
					reuseExistingServer: !process.env.CI,
					timeout: 180_000
				}
			}
		: {})
});
