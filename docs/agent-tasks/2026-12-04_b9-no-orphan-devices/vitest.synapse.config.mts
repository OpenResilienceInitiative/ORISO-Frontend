/**
 * Opt-in config for the B9 Synapse reproduction. Same transforms as the unit
 * project, but without `src/test/noNetwork.ts`: this test talks to a real
 * local homeserver on purpose. Never point it at a shared environment.
 */
import { defineConfig } from 'vite-plus';
import base from '../../../vitest.config.mts';

export default defineConfig({
	plugins: base.plugins,
	resolve: base.resolve,
	ssr: base.ssr,
	root: new URL('../../../', import.meta.url).pathname,
	test: {
		include: [
			'docs/agent-tasks/2026-12-04_b9-no-orphan-devices/*.synapse.test.ts'
		],
		setupFiles: ['./src/test/jsdomPolyfills.ts', './src/test/noLottie.ts'],
		env: {
			REACT_APP_KEYCLOAK_REALM: 'online-beratung',
			REACT_APP_API_URL: 'https://api.test.local'
		},
		testTimeout: 120_000
	}
});
