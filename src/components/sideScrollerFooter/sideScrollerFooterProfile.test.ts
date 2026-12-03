// @vitest-environment node

/**
 * C-W5 (Frank's Dev flow test, 1 Dec 2026): "Additional client information"
 * ends in huge, faded round back/next buttons. Measured on Dev the same day:
 * both pills 128×96 px, the idle "next" a white arrow on the pale
 * on-primary-container pink (#ffdad5 in dark mode, about 1.3:1).
 *
 * The profile footer keeps the shared component but gets ordinary-sized
 * pills whose arrows take the on-role of their surface, so every state is
 * legible in light, dark and high contrast. The wizard variant is untouched.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

const scss = readFileSync(
	resolve(
		process.cwd(),
		'src/components/sideScrollerFooter/sideScrollerFooter.styles.scss'
	),
	'utf8'
);

const block = (selector: string) => {
	const start = scss.indexOf(selector);
	expect(start).toBeGreaterThan(-1);
	const end = scss.indexOf('\n\t&--', start + selector.length);
	return scss.slice(start, end === -1 ? undefined : end);
};

describe('client profile footer (SideScrollerFooter profile variant)', () => {
	const profile = block('&--profile {');

	it('uses ordinary-sized pills, not the 128×96 wizard pills', () => {
		expect(profile).toMatch(
			/width:\s*\$side-scroller-profile-button-width/
		);
		expect(profile).toMatch(
			/height:\s*\$side-scroller-profile-button-height/
		);
		expect(scss).toMatch(
			/\$side-scroller-profile-button-height:\s*\$grid-base-six;/
		);
		expect(scss).toMatch(
			/\$side-scroller-profile-button-width:\s*\$grid-base \* 8;/
		);
	});

	it('does not paint the idle "next" with the pale on-primary-container', () => {
		expect(profile).not.toMatch(/footerButtonNextIdleColor/);
		expect(scss).not.toMatch(/--m3-on-primary-container/);
	});

	it('draws each arrow in the on-role of its surface', () => {
		expect(profile).toMatch(/--m3-on-secondary-container/);
		expect(profile).toMatch(/--m3-on-surface-variant/);
		expect(profile).toMatch(/--m3-on-primary\b/);
	});
});
