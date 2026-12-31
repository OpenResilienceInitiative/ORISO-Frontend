import path from 'node:path';
import stylelint from 'stylelint';
import { describe, expect, it } from 'vite-plus/test';

const plugin = path.join(
	process.cwd(),
	'scripts/stylelint/brand-text-contrast.cjs'
);
const check = (code: string, file = 'src/components/x/x.styles.scss') =>
	stylelint.lint({
		code,
		codeFilename: path.join(process.cwd(), file),
		customSyntax: 'postcss-scss',
		config: {
			plugins: [plugin],
			rules: {
				'oriso/brand-text-contrast': [
					true,
					{ ignoreFiles: ['src/components/login/'] }
				]
			}
		}
	});

describe('brand colour as text lint rule', () => {
	it.each([
		'.a { color: var(--m3-primary, #a5000a); }',
		'.a { color: var(--m3-primary-container); }',
		'.a svg { fill: var(--skin-color-primary); }',
		'.a { stroke: var(--primary, red) !important; }'
	])('rejects a brand fill token as ink: %s', async (code) => {
		expect((await check(code)).errored).toBe(true);
	});

	it.each([
		'.a { color: var(--oriso-primary-text, var(--m3-primary)); }',
		'.a { color: var(--oriso-primary-container-text, #cc1e1c); }',
		'.a { background: var(--m3-primary); color: var(--m3-on-primary); }',
		'.a { border: 1px solid var(--m3-primary-container); }',
		'.a { color: var(--m3-primary-fixed); }'
	])('accepts legible inks and fills: %s', async (code) => {
		expect((await check(code)).errored).toBe(false);
	});

	it('leaves ignored files to their owners', async () => {
		expect(
			(
				await check(
					'.a { color: var(--m3-primary); }',
					'src/components/login/login.styles.scss'
				)
			).errored
		).toBe(false);
	});
});
