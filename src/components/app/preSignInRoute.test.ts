import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vite-plus/test';
import { isPreSignInPath, PRE_SIGN_IN_PATH } from './preSignInRoute';

describe('pages before sign-in', () => {
	it('paints the first frame with the same routes the app uses', () => {
		const html = fs.readFileSync(
			path.join(process.cwd(), 'src/pages/app.html'),
			'utf8'
		);
		expect(html).toContain(`${PRE_SIGN_IN_PATH.source}/.test(`);
	});

	it.each([
		['/login', true],
		['/Login/', true],
		['/registration', true],
		['/registration/topic-selection', true],
		['/schulden/registration', true],
		['/invite/abc', true],
		['/invite/abc/schulden', true],
		['/sessions/user/view', false],
		['/profile/allgemeines', false],
		['/theme-demo', false],
		['/', false]
	])('%s → %s', (pathname, expected) => {
		expect(isPreSignInPath(pathname)).toBe(expected);
	});
});
