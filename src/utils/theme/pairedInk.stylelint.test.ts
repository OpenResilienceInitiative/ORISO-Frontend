import path from 'node:path';
import stylelint from 'stylelint';
import { describe, expect, it } from 'vite-plus/test';

const plugin = path.join(process.cwd(), 'scripts/stylelint/paired-ink.cjs');
const check = (code: string) =>
	stylelint.lint({
		code,
		codeFilename: path.join(process.cwd(), 'src/components/x/x.scss'),
		customSyntax: 'postcss-scss',
		config: { plugins: [plugin], rules: { 'oriso/paired-ink': true } }
	});
const errors = async (code: string) =>
	(await check(code)).results[0].warnings.map((w) => w.text);

describe('every fill carries its own ink (FE#1134)', () => {
	it.each([
		// "Gast wählt": the tonal split button on the grey secondary fill.
		'$sb-secondary: var(--m3-secondary, #4c555f); $sb-on-primary: var(--m3-on-primary, #fff); .a { background: $sb-secondary; color: $sb-on-primary; }',
		'$ink: var(--m3-on-primary); .a { background: var(--m3-secondary); color: $ink; } .b { $ink: var(--m3-on-secondary); }',
		// "Auflegen": the magenta hang-up on the error container.
		'.a { background: var(--m3-error-container, #de0077); color: var(--m3-on-primary, #fff); }',
		'.a { background-color: var(--m3-primary); color: var(--m3-on-primary-container); }',
		'.a { background: var(--m3-primary-container); color: var(--m3-on-primary); }',
		'.a { background: var(--m3-secondary-container); color: var(--m3-on-surface-variant); }'
	])('rejects a borrowed ink: %s', async (code) => {
		expect(await errors(code)).toHaveLength(1);
	});

	it.each([
		'.a { background: var(--m3-secondary); color: var(--m3-on-secondary); }',
		'.a { background: var(--m3-error-container); color: var(--m3-on-error-container); }',
		'.a { background: var(--m3-primary-fixed); color: var(--m3-on-primary-fixed-variant); }',
		'.a { background: var(--m3-surface-container-high); color: var(--m3-on-surface-variant); }',
		// A tint over a surface has no single fill; the rule stays out.
		'.a { background: color-mix(in srgb, var(--m3-primary) 12%, var(--m3-surface)); color: var(--m3-on-surface); }',
		// Ink alone, or a fill alone, is not a pairing.
		'.a { color: var(--m3-on-primary); }',
		'.a { background: var(--m3-primary); }'
	])('accepts a matching pair: %s', async (code) => {
		expect(await errors(code)).toEqual([]);
	});

	it('names the right ink in the message', async () => {
		const [text] = await errors(
			'.a { background: var(--m3-secondary); color: var(--m3-on-primary); }'
		);
		expect(text).toContain('var(--m3-on-secondary)');
	});
});
