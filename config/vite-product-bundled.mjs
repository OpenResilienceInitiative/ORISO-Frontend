import http from 'node:http';
import { createRequire } from 'node:module';
import express from 'express';
import {
	assetNotFound,
	browserHost,
	createDevelopmentMiddleware,
	isAssetPath,
	publicBase
} from './vite-product-dev-middleware.mjs';

const require = createRequire(import.meta.url);

/** Serves a finished bundle with the development proxy routes. */
export async function serveBundledProduct(environment, { outDir, host, port }) {
	const { paths } = environment;
	const base = publicBase(paths);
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
	// Before the package proxy, which only knows the files in `public`.
	app.use(base || '/', express.static(outDir, { index: false }));
	if (middleware.packageProxy) app.use(middleware.packageProxy);
	app.use((req, res, next) => {
		if (req.method !== 'GET' && req.method !== 'HEAD') return next();
		// A missing file is an error; only page addresses open the app.
		if (isAssetPath(req.path, base)) return assetNotFound(res);
		return middleware.redirect(req, res, () =>
			res.sendFile('beratung-hilfe.html', { root: outDir })
		);
	});
	const server = http.createServer(app);
	// The package proxy answers upgrades past Express, so the host check needs
	// its own listener, ahead of the one the proxy adds on its first request.
	if (middleware.packageProxy) server.on('upgrade', middleware.checkUpgrade);
	await new Promise((resolve, reject) => {
		server.once('error', reject);
		server.listen(port, host, () => {
			server.off('error', reject);
			resolve();
		});
	});
	return {
		url: `http://${browserHost(host)}:${server.address().port}${base}`,
		close: () =>
			new Promise((resolve, reject) => {
				server.close((error) => (error ? reject(error) : resolve()));
				// Upgraded sockets no longer count as the server's connections.
				middleware.closeUpgrades();
				server.closeAllConnections();
			})
	};
}
