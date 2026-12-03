import { createRequire } from 'node:module';
import postcss from 'postcss';
import { compile, middleware, serialize, stringify } from 'stylis';
import { describe, expect, it } from 'vitest';
import { convertDeclaration, fontPxToRemStylis } from './fontPxToRem';

const postcssPlugin = createRequire(import.meta.url)(
	'../../../config/fontPxToRem.js'
);

const CASES: Array<[string, string, string]> = [
	['font-size', '14px', '0.875rem'],
	['line-height', '20px', '1.25rem'],
	['letter-spacing', '0.5px', '0.0313rem'],
	[
		'font',
		'500 14px/20px Inter, sans-serif',
		'500 0.875rem/1.25rem Inter, sans-serif'
	],
	['font-size', 'max(12px, 1vw)', 'max(0.75rem, 1vw)'],
	['font-size', 'calc(1rem + 2px)', 'calc(1rem + 0.125rem)'],
	['font-size', '0px', '0'],
	['--message-font-size', '16px', '1rem'],
	['--line-height-primary', '24px', '1.5rem'],
	['--emoji-picker-text-size', '20px', '1.25rem'],
	['line-height', '1.4', '1.4'],
	['font-size', '1.125rem', '1.125rem'],
	// Boxes keep px: the text grows, its container follows the content.
	['height', '120px', '120px'],
	['padding', '8px 12px', '8px 12px'],
	['--card-gap', '16px', '16px'],
	['border', '1px solid red', '1px solid red']
];

describe('fontPxToRem', () => {
	it.each(CASES)('%s: %s → %s', (prop, value, expected) => {
		expect(convertDeclaration(prop, value)).toBe(expected);
	});

	it('the PostCSS plugin applies the same rule as the Emotion plugin', () => {
		for (const [prop, value] of CASES)
			expect(postcssPlugin.convertDeclaration(prop, value)).toBe(
				convertDeclaration(prop, value)
			);
	});

	it.each<[string, string, Array<[string, string]>, string]>([
		// A chip/button row: height without a px width grows with its label.
		[
			'height',
			'24px',
			[
				['padding', '0 9px'],
				['font-size', '12px']
			],
			'1.5rem'
		],
		['height', '24px', [['padding', '0 9px']], '24px'],
		[
			'min-height',
			'32px',
			[
				['width', '100%'],
				['line-height', '20px']
			],
			'2rem'
		],
		// An initials avatar: a square grows as a whole.
		['width', '40px', [['height', '40px']], '2.5rem'],
		['height', '40px', [['width', '40px']], '2.5rem'],
		// A fixed-size panel or a non-square box keeps its px.
		['height', '40px', [['width', '320px']], '40px'],
		['width', '320px', [['height', '320px']], '320px'],
		['height', '64px', [], '64px'],
		['max-width', '48px', [['padding', '0']], '3rem'],
		['min-height', '44px', [], '2.75rem'],
		['width', '40px', [], '40px'],
		['height', '1px', [], '1px'],
		['height', 'calc(100% - 16px)', [], 'calc(100% - 16px)']
	])('box %s: %s next to %j → %s', (prop, value, siblings, expected) => {
		expect(convertDeclaration(prop, value, siblings)).toBe(expected);
		expect(postcssPlugin.convertDeclaration(prop, value, siblings)).toBe(
			expected
		);
	});

	it('keeps px boxes in a rule marked fixed-box, still scales its text', async () => {
		const { css } = await postcss([postcssPlugin()]).process(
			'.a{/*! text-size: fixed-box — toolbar */height:44px;width:44px;font-size:14px}.b{height:44px;width:44px}',
			{ from: undefined }
		);
		expect(css).toBe(
			'.a{height:44px;width:44px;font-size:0.875rem}.b{height:2.75rem;width:2.75rem}'
		);
	});

	it('drops the byte-order mark Sass puts in front of compressed non-ASCII CSS', async () => {
		// Production: sass-loader compiles compressed; a non-ASCII character
		// makes Sass prepend U+FEFF. Concatenated into a chunk, it glued itself
		// to the first selector (`﻿.composerToolbar`), which then matched
		// nothing (dev.oriso.org v2.0.19, composer bar in two rows).
		const sass = createRequire(import.meta.url)('sass') as {
			compileString: (
				source: string,
				options: { style: 'compressed' }
			) => { css: string };
		};
		const compiled = sass.compileString(
			'.composerToolbar{/*! text-size: fixed-box — x */display:flex;height:44px;width:44px}',
			{ style: 'compressed' }
		).css;
		expect(compiled.charCodeAt(0)).toBe(0xfeff);
		const { css } = await postcss([postcssPlugin()]).process(compiled, {
			from: undefined
		});
		expect(css.charCodeAt(0)).not.toBe(0xfeff);
		expect(css.startsWith('.composerToolbar{display:flex')).toBe(true);
	});

	it('loud comments in our SCSS stay ASCII (no BOM in compressed output)', async () => {
		const { readFileSync } = await import('node:fs');
		const { globSync } = await import('glob');
		const offenders = globSync('src/**/*.scss').flatMap((file: string) =>
			[...readFileSync(file, 'utf8').matchAll(/\/\*![\s\S]*?\*\//g)]
				.filter(([comment]) => /[^\t\n\r -~]/.test(comment))
				.map(([comment]) => `${file}: ${comment.slice(0, 60)}`)
		);
		expect(offenders).toEqual([]);
	});

	it('rewrites MUI/Emotion output before it is inserted', () => {
		const css = serialize(
			compile(
				'.a{font-size:14px;line-height:20px;padding:8px;font-size:16px !important;height:32px;}.b{height:40px;width:40px;}'
			),
			middleware([fontPxToRemStylis, stringify])
		);
		expect(css).toBe(
			'.a{font-size:0.875rem;line-height:1.25rem;padding:8px;font-size:1rem!important;height:2rem;}.b{height:2.5rem;width:2.5rem;}'
		);
	});
});
