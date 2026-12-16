import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vite-plus/test';

/* #1684 (option C): the page's own fallback for a Referrer-Policy. A page
   address must not travel to other sites in the Referer header; the HTTP
   response header (ORISO-Helm/ingress) is the primary control. */
it('keeps the same-origin referrer policy in the app page', () => {
	const html = readFileSync(resolve(__dirname, 'app.html'), 'utf8');
	expect(html).toMatch(
		/<meta\s+name="referrer"\s+content="(same-origin|no-referrer|strict-origin)"\s*\/?>/
	);
});
