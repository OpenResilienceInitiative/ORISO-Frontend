// @vitest-environment node
/**
 * Dev test 2 Dec 2026: the composer's toolbar sat on top of the empty text
 * field. Sass writes a byte-order mark in front of compressed output that
 * holds a non-ASCII character — an em dash in a `/*! text-size: fixed-box — … *\/`
 * comment is enough. The production build joins many files into one CSS
 * chunk, so the mark lands in the middle of it and turns the next selector
 * into `﻿.composerToolbar`, which matches nothing: the toolbar lost
 * `display: flex` and its two button groups stacked over the placeholder.
 */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as sass from 'sass';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const root = path.resolve(__dirname, '../../..');
const { sassOptions } = require(path.join(root, 'config/sassOptions.js'));
const settings = path
	.join(root, 'src/resources/styles/settings.scss')
	.replace(/\\/g, '/');

/** The production build: settings first, compressed, the shared options. */
const compileForProduction = (file: string) =>
	sass.compileString(`@import "${settings}"; ${readFileSync(file, 'utf8')}`, {
		...sassOptions,
		style: 'compressed',
		url: pathToFileURL(file),
		// webpack's `~` prefix: a package in node_modules.
		importers: [
			{
				findFileUrl: (url: string) =>
					url.startsWith('~')
						? new URL(
								url.slice(1),
								pathToFileURL(path.join(root, 'node_modules/'))
							)
						: null
			}
		],
		silenceDeprecations: ['import', 'global-builtin', 'mixed-decls']
	} as sass.StringOptions<'sync'>).css;

describe('compressed Sass output in the production build', () => {
	it.each([
		'src/components/messageSubmitInterface/inputField/composerToolbar.styles.scss',
		'src/components/sessionHeader/sessionHeader.styles.scss'
	])('%s starts with its first rule, not a byte-order mark', (file) => {
		const css = compileForProduction(path.join(root, file));
		expect(css).not.toContain('﻿');
		expect(css).not.toMatch(/^@charset/);
	});

	it('keeps non-ASCII text intact without a byte-order mark', () => {
		const css = sass.compileString(
			'.a{/*! text-size: fixed-box — why */content:"…"}',
			{ ...sassOptions, style: 'compressed' }
		).css;
		expect(css.startsWith('.a{')).toBe(true);
		expect(css).toContain('—');
	});
});
