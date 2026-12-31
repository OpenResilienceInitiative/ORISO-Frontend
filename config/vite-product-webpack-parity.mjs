import path from 'node:path';

/** Id of the JSON data block in the app page that lists the files to prefetch. */
export const prefetchListId = 'oriso-prefetch-files';

const localRequire = /\brequire\((['"])(\.{1,2}\/[^'"]+)\1\)/g;
const typescriptFile = /\.tsx?$/;

const cleanId = (id) => id.split('?')[0].split(path.sep).join('/');

/**
 * Some call code loads its neighbour with `require('./…')` inside a handler.
 * The production bundler resolves that. The development server hands each
 * module to the browser unbundled, where `require` does not exist, so starting
 * or receiving a call would throw. There, import the module instead.
 */
export function localRequirePlugin(appSrc) {
	const root = cleanId(appSrc) + '/';
	return {
		name: 'oriso-product-local-require',
		apply: 'serve',
		enforce: 'pre',
		transform(code, id) {
			const file = cleanId(id);
			if (!file.startsWith(root) || !typescriptFile.test(file)) return;
			const names = new Map();
			const body = code.replace(localRequire, (_, quote, request) => {
				if (!names.has(request))
					names.set(request, `__orisoRequired${names.size}`);
				return names.get(request);
			});
			if (!names.size) return;
			// Imports are hoisted: appending them keeps every line number.
			const imports = [...names].map(
				([request, name]) =>
					`import * as ${name} from ${JSON.stringify(request)};`
			);
			return { code: `${body}\n${imports.join('\n')}\n`, map: null };
		}
	};
}

const withStaticImports = (bundle, fileNames) => {
	const files = new Set();
	const visit = (fileName) => {
		const chunk = bundle[fileName];
		if (files.has(fileName) || chunk?.type !== 'chunk') return;
		files.add(fileName);
		chunk.viteMetadata?.importedCss?.forEach((css) => files.add(css));
		chunk.imports.forEach(visit);
	};
	fileNames.forEach(visit);
	return files;
};

/** Runs in the browser, as the only content of the `appPrefetch` chunk. */
const prefetchModule = `
const list = document.getElementById(${JSON.stringify(prefetchListId)});
for (const href of JSON.parse(list?.textContent || '[]')) {
	const link = document.createElement('link');
	link.rel = 'prefetch';
	link.href = href;
	if (href.endsWith('.js')) link.crossOrigin = '';
	document.head.appendChild(link);
}
`;

/**
 * Webpack turns the `webpackPrefetch` imports of `appPrefetch.ts` into
 * `<link rel="prefetch">` tags once that chunk has loaded (#2774). Vite ignores
 * the comment. In a production build, write the same file list into the app
 * page, which is never cached, and let the chunk add the tags from it.
 */
export function appPrefetchPlugin({ appSrc, publicPath }) {
	const prefetchFile = cleanId(
		path.join(appSrc, 'components/app/appPrefetch.ts')
	);
	const targets = new Set();
	return {
		name: 'oriso-product-app-prefetch',
		apply: 'build',
		enforce: 'pre',
		async transform(code, id) {
			if (cleanId(id) !== prefetchFile) return;
			for (const [, request] of code.matchAll(
				/webpackPrefetch: true \*\/\s*'([^']+)'/g
			)) {
				const resolved = await this.resolve(request, id);
				if (!resolved)
					throw new Error(`Cannot resolve prefetched ${request}`);
				targets.add(cleanId(resolved.id));
			}
			if (!targets.size)
				throw new Error('appPrefetch.ts names no webpackPrefetch file');
			return { code: prefetchModule, map: null, moduleSideEffects: true };
		},
		transformIndexHtml: {
			order: 'post',
			handler(html, { bundle, filename }) {
				if (
					!targets.size ||
					path.basename(filename) !== 'beratung-hilfe.html'
				)
					return html;
				const chunks = Object.values(bundle).filter(
					(file) => file.type === 'chunk'
				);
				const wanted = [...targets].map((target) => {
					const chunk = chunks.find((candidate) =>
						candidate.moduleIds.some((id) => cleanId(id) === target)
					);
					if (!chunk)
						throw new Error(`No chunk holds prefetched ${target}`);
					return chunk.fileName;
				});
				const urls = [...withStaticImports(bundle, wanted)].map(
					(fileName) => publicPath + fileName
				);
				return html.replace(
					/<\/head\s*>/i,
					`<script type="application/json" id="${prefetchListId}">${JSON.stringify(urls)}</script>\n$&`
				);
			}
		}
	};
}
