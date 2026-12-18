import { describe, expect, it } from 'vite-plus/test';
import {
	EMAIL_IDS,
	EMAIL_LOCALES,
	EMAIL_LOCALE_LANG,
	buildEmail
} from './index';
import { emailLogoLockup } from './kit/emailAtoms';
import { emailSampleBrand } from './kit/emailTokens';

/**
 * Static check against what e-mail clients actually support.
 *
 * It catches markup that looks fine in a browser preview but breaks in a
 * client with an old layout engine, such as Outlook. It does not replace
 * looking at the mail in real clients. Every rule below is a real client
 * behaviour, named.
 */

const cases = EMAIL_LOCALES.flatMap((locale) =>
	EMAIL_IDS.map((id) => ({ locale, id, html: buildEmail(id, locale).html }))
);

/**
 * The real `<style>` block — the only place non-inline CSS is allowed.
 *
 * Skips the MSO conditional comment, which also contains a `<style>` and is a
 * font override for Word's engine rather than the stylesheet.
 */
const styleBlock = (html: string): string =>
	html
		.replace(/<!--\[if mso\]>[\s\S]*?<!\[endif\]-->/g, '')
		.match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? '';

/** Everything outside `<head>` — the part a client may strip styles from. */
const body = (html: string): string => html.split('</head>')[1] ?? '';

describe('e-mail client compatibility', () => {
	describe.each(cases)('$locale/$id', ({ html, locale }) => {
		it('lays out with tables, not with CSS layout', () => {
			// Outlook's Word rendering engine supports no flex or grid, and
			// Gmail strips `position` outright.
			expect(body(html)).not.toMatch(/display\s*:\s*(flex|grid)/);
			expect(body(html)).not.toMatch(/position\s*:\s*(absolute|fixed)/);
			expect(body(html)).not.toMatch(/float\s*:\s*(left|right)/);
		});

		it('carries no external or scripted resources', () => {
			// A remote stylesheet is stripped, a script is stripped and marks
			// the message as suspicious, and a webfont request delays render.
			expect(html).not.toMatch(/<script/i);
			expect(html).not.toMatch(/<link[^>]+stylesheet/i);
			expect(html).not.toMatch(/@import/);
			expect(html).not.toMatch(/@font-face/);
		});

		it('inlines every style that carries the layout', () => {
			// The <style> block exists solely for the media query and the
			// resets. Gmail's Android app strips it on non-Gmail accounts, and
			// the mail still has to arrive readable.
			const block = styleBlock(html);
			const outsideMediaQuery = block
				.replace(/@media[^{]*\{[\s\S]*\}/, '')
				.trim();
			expect(outsideMediaQuery).toMatch(/^(img|table|a\[x-apple)/);
			expect(block).not.toMatch(/\.wrap\s*\{[^}]*width:600/);
		});

		it('uses no CSS custom properties', () => {
			// No e-mail client resolves them, so every token must be a literal
			// value. That is why the e-mail kit does not use the app's theme.
			expect(html).not.toMatch(/var\(--/);
			expect(html).not.toMatch(/--[a-z-]+\s*:/);
		});

		it('gives every image an alt text and a size', () => {
			for (const img of html.match(/<img[^>]*>/g) ?? []) {
				expect(img, `alt missing: ${img}`).toMatch(/\salt="/);
				// A width attribute, or width:auto so a logo of unknown size
				// keeps its proportions.
				expect(img, `proportional width missing: ${img}`).toMatch(
					/\swidth="|width:auto/
				);
				expect(img, `height missing: ${img}`).toMatch(/\sheight="/);
			}
		});

		it('sets a background colour on the element, not only in CSS', () => {
			// Outlook ignores `background-color` on a <td> often enough that
			// the `bgcolor` attribute is still the reliable form.
			for (const cell of body(html).match(
				/<t[dr][^>]*background-color:[^>]*>/g
			) ?? []) {
				expect(cell, `bgcolor missing: ${cell}`).toMatch(/bgcolor="/);
			}
		});

		it('keeps the column width as an attribute as well as CSS', () => {
			// Word's engine ignores max-width, so the legacy width attribute is
			// what actually constrains the column there.
			expect(body(html)).toMatch(/width="600"/);
		});

		it('states a language and a character set', () => {
			// Read from the catalogue, so adding a language needs no test edit.
			expect(html).toContain(
				`<html lang="${EMAIL_LOCALE_LANG[locale]}">`
			);
			expect(html).toMatch(/<meta charset="utf-8">/i);
		});

		it('declares how it wants to be treated in dark mode', () => {
			// Without this, several clients invert the palette by themselves
			// and the tenant colour becomes something else entirely.
			expect(html).toMatch(/name="color-scheme"/);
			expect(html).toMatch(/name="supported-color-schemes"/);
		});

		it('protects dates and addresses from iOS data detectors', () => {
			expect(styleBlock(html)).toMatch(/a\[x-apple-data-detectors\]/);
		});

		it('opts bordered rounded tables out of border-collapse', () => {
			// The stylesheet resets table{border-collapse:collapse}, and
			// border-radius has no effect on a collapsed-border table: clients
			// round the background but draw the 1px outline square (observed
			// in Roundcube). Every table combining a radius with a border must
			// therefore carry border-collapse:separate inline.
			for (const table of body(html).match(/<table[^>]*>/g) ?? []) {
				if (/border-radius/.test(table) && /border:1px/.test(table)) {
					expect(table, `border-collapse missing: ${table}`).toMatch(
						/border-collapse:separate/
					);
				}
			}
		});

		it('stays under the Gmail clipping threshold', () => {
			// Gmail clips a message past ~102KB and hides the rest behind a
			// "View entire message" link — which, on these mails, would hide
			// the privacy promise and the unsubscribe link.
			expect(Buffer.byteLength(html, 'utf8')).toBeLessThan(102_000);
		});
	});
});

describe('header logo lockup', () => {
	// The brand name always stands beside the logo, so the logo is decorative:
	// a failed image must not repeat the name as alt text next to itself.
	it('shows the logo and the name, with a decorative empty alt', () => {
		const header = emailLogoLockup(emailSampleBrand);
		const img = header.match(/<img [^>]*>/)?.[0] ?? '';
		expect(img).toContain('src="/logo512.png"');
		expect(img).toContain(' alt=""');
		expect(img).toContain('height="48"');
		expect(img).toContain('width:auto;height:48px;');
		expect(img).toContain('border:0');
		expect(header).toContain('>Online-Beratung</td>');
	});

	it('emits no <img> at all without a logo, only the name', () => {
		const header = emailLogoLockup({ ...emailSampleBrand, logoUrl: '' });
		expect(header).not.toContain('<img');
		expect(header).toContain('>Online-Beratung</td>');
	});
});
