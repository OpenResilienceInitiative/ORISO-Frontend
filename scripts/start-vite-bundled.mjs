/**
 * Builds the app in development mode and serves the result with the
 * development proxy routes. For browser tests that send every request through
 * their own proxy (Cypress): `npm run dev` serves some 1,700 single modules per
 * page load, which takes Cypress longer than its request timeout.
 */
import path from 'node:path';
import { build } from 'vite';
import {
	createProductConfig,
	loadProductEnvironment
} from '../config/vite-product-config.mjs';
import { serveBundledProduct } from '../config/vite-product-bundled.mjs';

process.env.NODE_ENV = 'development';
process.env.BABEL_ENV = 'development';
const environment = loadProductEnvironment({ mode: 'development' });
const { paths } = environment;
process.env.REACT_APP_CSRF_WHITELIST_HEADER_PROPERTY =
	process.env.CSRF_WHITELIST_HEADER_FOR_LOCAL_DEVELOPMENT;
const config = await createProductConfig({ mode: 'development' });
// Never the release folder: this bundle holds local test settings.
const outDir = path.join(paths.appNodeModules, '.cache/vite-product-bundled');
await build({
	...config,
	logLevel: 'warn',
	build: { ...config.build, outDir, minify: false, sourcemap: false }
});

const server = await serveBundledProduct(environment, {
	outDir,
	host: process.env.HOST ?? '0.0.0.0',
	port: Number.parseInt(process.env.PORT, 10) || 3000
});
console.log(`Serving the bundled app at ${server.url}`);
for (const signal of ['SIGINT', 'SIGTERM'])
	process.once(signal, () => server.close().then(() => process.exit(0)));
