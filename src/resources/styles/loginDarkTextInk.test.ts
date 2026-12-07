import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

const mapping = () =>
	fs.readFileSync(
		path.join(
			process.cwd(),
			'src/resources/styles/mui-variables-mapping.scss'
		),
		'utf8'
	);

const block = (scss: string, selector: string) => {
	const start = scss.indexOf(`${selector} {`);
	return start < 0 ? '' : scss.slice(start, scss.indexOf('\n}', start));
};

/*
 * The pages before sign-in (login, one-time code, forgot password) follow
 * the system's dark mode with a marker on the body. `.text` reads its ink
 * from `--oriso-text-high/-low`; without them on that marker the text
 * fell back to black on the dark surface (contrast 1.3).
 */
describe('text ink on the dark pages before sign-in', () => {
	it.each([
		['--oriso-text-high', '--m3-on-surface'],
		['--oriso-text-low', '--m3-on-surface-variant']
	])('%s follows %s', (token, source) => {
		const login = block(mapping(), 'body[data-oriso-login-dark]');
		expect(login).toContain(`${token}: var(${source}`);
	});

	it('matches the signed-in dark scheme', () => {
		const scss = mapping();
		const signedIn = block(scss, "html[data-oriso-personal-scheme='dark']");
		const login = block(scss, 'body[data-oriso-login-dark]');
		for (const token of [
			'--oriso-text-high',
			'--oriso-text-low',
			'--oriso-text-disabled'
		]) {
			const line = (css: string) =>
				css.slice(
					css.indexOf(`${token}:`),
					css.indexOf(';', css.indexOf(`${token}:`))
				);
			expect(line(login)).toBe(line(signedIn));
		}
	});
});
