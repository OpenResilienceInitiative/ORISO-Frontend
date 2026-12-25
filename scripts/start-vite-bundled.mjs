/**
 * Builds the app in development mode and serves the result with the
 * development proxy routes. For browser tests that send every request through
 * their own proxy (Cypress): `npm run dev` serves some 1,700 single modules per
 * page load, which takes Cypress longer than its request timeout.
 */
import path from 'node:path';
import { createRequire } from 'node:module';
import express from 'express';
import { build } from 'vite';
import {
	createProductConfig,
	loadProductEnvironment
} from '../config/vite-product-config.mjs';
import { createDevelopmentMiddleware } from '../config/vite-product-dev-middleware.mjs';

const require = createRequire(import.meta.url);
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

const host = process.env.HOST ?? '0.0.0.0';
const port = Number.parseInt(process.env.PORT, 10) || 3000;
const middleware = createDevelopmentMiddleware(environment, { host });
const app = express();
app.disable('x-powered-by');
app.use(middleware.checkHost);
for (const { method, middleware: handle, path: route = '/' } of require(
	paths.proxySetup
)(paths.storagePath))
	app.use(route, (req, res, next) =>
		method && req.method !== method ? next() : handle(req, res, next)
	);
app.use(middleware.headers);
if (middleware.packageProxy) app.use(middleware.packageProxy);
app.use(express.static(outDir, { index: false }));
// A missing file is an error; only page addresses open the app.
app.use('/static', (_req, res) =>
	res.status(404).type('text').send('Not found')
);
app.use((req, res, next) =>
	req.method === 'GET' || req.method === 'HEAD'
		? res.sendFile(path.join(outDir, 'beratung-hilfe.html'))
		: next()
);
const server = app.listen(port, host, () =>
	console.log(`Serving the bundled app at http://localhost:${port}`)
);
for (const signal of ['SIGINT', 'SIGTERM'])
	process.once(signal, () => {
		server.close(() => process.exit(0));
		server.closeAllConnections();
	});
