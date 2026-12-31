const path = require('path');

/**
 * Static serving for the built frontend, extracted from server.js so the
 * routing rules are testable (staticServing.test.js).
 *
 * Order matters:
 *  1. config.js — runtime configuration, never cached.
 *  2. /static — build output. js, css and media are named by content hash and
 *     cached for a year; the rest (avatar SVGs) for a day. A miss is a HARD
 *     404 (see below), never the SPA shell.
 *  3. Extension routes — root-level assets (favicon, logos, fonts).
 *  4. Root serve-static with the SPA shell as index.
 *
 * The SPA fallback (registerSpaFallback) is registered separately, AFTER the
 * API proxy middlewares, exactly as before the extraction.
 */

const SPA_SHELL = 'beratung-hilfe.html';

// The shell references chunks by content hash. A cached shell after a deploy
// points at chunks the server no longer has, so the browser must revalidate
// it on every load; "no-cache" still allows a cheap 304 via ETag.
const setShellCacheHeader = (res, filePath) => {
	if (filePath.endsWith('.html')) {
		res.setHeader('Cache-Control', 'no-cache');
	}
};
const registerBuildAssetRoutes = async (app, buildPath) => {
	const serveStatic = (await import('serve-static')).default;

	app.get(
		'/config.js',
		serveStatic(buildPath, {
			maxAge: 0,
			setHeaders: (res) => {
				res.setHeader(
					'Cache-Control',
					'no-store, no-cache, must-revalidate'
				);
			}
		})
	);

	for (const dir of ['js', 'css', 'media']) {
		app.use(
			`/static/${dir}`,
			serveStatic(path.join(buildPath, 'static', dir), {
				maxAge: '1y',
				immutable: true
			})
		);
	}
	app.use(
		'/static',
		serveStatic(path.join(buildPath, 'static'), { maxAge: '1d' })
	);
	// A miss under /static MUST be a hard 404. The build files are named by
	// content hash, so "not found" only happens when the deployed build and
	// the client's chunk map disagree (rolling update race, stale shell).
	// Falling through to the SPA shell — the pre-fix behaviour — put HTML
	// under the .js URL with the shell's own ETag; the browser then
	// revalidated it 304 forever, import() kept failing, and the login
	// route or the stage composition stayed broken until the next deploy.
	// A 404 is not cached: one reload heals the session.
	app.use('/static', (req, res) => {
		res.status(404)
			.set('Cache-Control', 'no-store')
			.type('txt')
			.send('Not found');
	});
	// A failed read has already set the file's long cache header; without this
	// the browser could keep the 500 for a year.
	app.use('/static', (err, req, res, next) => {
		if (!res.headersSent) res.set('Cache-Control', 'no-store');
		next(err);
	});

	app.get(
		/\.(?:css|js|jpe?g|png|gif|ico|cur|heic|webp|tiff?|mp[34eg]|a(?:ac|vi)|o(?:gg|gv)|flv|wmv)$/,
		serveStatic(buildPath, { maxAge: '1d' })
	);
	app.get(
		/.(?:svgz?|ttf|ttc|otf|eot|woff2?)$/,
		serveStatic(buildPath, { maxAge: '1d' })
	);
	app.use(
		serveStatic(buildPath, {
			index: SPA_SHELL,
			setHeaders: setShellCacheHeader
		})
	);
};

const registerSpaFallback = (app, buildPath) => {
	app.get('*', (req, res) => {
		res.sendFile(path.join(buildPath, SPA_SHELL), {
			headers: { 'Cache-Control': 'no-cache' }
		});
	});
};

module.exports = { registerBuildAssetRoutes, registerSpaFallback };
