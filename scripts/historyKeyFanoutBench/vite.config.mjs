// Serves the benchmark page. Like vite.matrix-smoke.config.ts, but with its
// own dependency cache so a dev and a prototype checkout can run side by side.
import { defineConfig } from 'vite';
import { createReadStream } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

export default defineConfig({
	root,
	cacheDir: resolve(root, process.env.BENCH_VITE_CACHE ?? '.vite-bench'),
	server: { fs: { strict: false } },
	plugins: [
		{
			name: 'bench-wasm',
			configureServer(server) {
				server.middlewares.use((request, response, next) => {
					if (!request.url?.endsWith('matrix_sdk_crypto_wasm_bg.wasm')) {
						next();
						return;
					}
					response.setHeader('Content-Type', 'application/wasm');
					createReadStream(
						resolve(
							root,
							'node_modules/@matrix-org/matrix-sdk-crypto-wasm/pkg/matrix_sdk_crypto_wasm_bg.wasm'
						)
					).pipe(response);
				});
			}
		}
	]
});
