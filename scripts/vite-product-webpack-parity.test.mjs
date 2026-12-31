import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
	appPrefetchPlugin,
	localRequirePlugin,
	prefetchListId
} from '../config/vite-product-webpack-parity.mjs';

const appSrc = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	'../src'
);

test('development replaces local require calls, which a browser does not have', () => {
	const plugin = localRequirePlugin(appSrc);
	const id = path.join(appSrc, 'components/call/startRoomCall.ts');
	const source = `const lazy = () =>\n\trequire('../../services/CallManager').callManager;`;
	const { code } = plugin.transform(source, id);
	assert.equal(plugin.apply, 'serve');
	assert.doesNotMatch(code, /\brequire\(/);
	assert.match(code, /__orisoRequired0\.callManager/);
	assert.match(
		code,
		/import \* as __orisoRequired0 from "..\/..\/services\/CallManager";/
	);
	assert.equal(plugin.transform(`require('react')`, id), undefined);
	assert.equal(plugin.transform(source, '/elsewhere/file.ts'), undefined);
});

test('the app page lists prefetched chunks with their static imports and styles', async () => {
	const plugin = appPrefetchPlugin({ appSrc, publicPath: '/' });
	const id = path.join(appSrc, 'components/app/appPrefetch.ts');
	const context = {
		resolve: async (request) => ({
			id: path.join(path.dirname(id), `${request}.tsx`)
		})
	};
	const { code } = await plugin.transform.call(
		context,
		`import(/* webpackPrefetch: true */ './AuthenticatedApp')`,
		id
	);
	assert.match(code, /link\.rel = 'prefetch'/);
	const chunk = (fileName, imports, moduleIds = [], css = []) => ({
		type: 'chunk',
		fileName,
		imports,
		moduleIds,
		viteMetadata: { importedCss: new Set(css) }
	});
	const bundle = {
		'app.js': chunk(
			'app.js',
			['shared.js'],
			[path.join(appSrc, 'components/app/AuthenticatedApp.tsx')],
			['app.css']
		),
		'shared.js': chunk('shared.js', ['app.js']),
		'other.js': chunk('other.js', [])
	};
	const render = (filename) =>
		plugin.transformIndexHtml.handler('<head></head>', {
			bundle,
			filename
		});
	assert.equal(
		render('beratung-hilfe.html'),
		`<head><script type="application/json" id="${prefetchListId}">["/app.js","/app.css","/shared.js"]</script>\n</head>`
	);
	assert.equal(render('error.404.html'), '<head></head>');
	delete bundle['app.js'];
	assert.throws(() => render('beratung-hilfe.html'), /No chunk holds/);
});
