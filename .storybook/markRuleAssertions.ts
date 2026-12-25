import { expect } from 'storybook/test';

/**
 * ADR-023 in a play test. Inside `scope` every mark is one of three kinds:
 * - action: a real <button> with a name; the only kind with a pointer;
 * - info: role="img" with aria-label and title, default cursor, no click;
 * - decoration: an svg/img that is aria-hidden (a visible word names it).
 * The round action class `.teamDiscussionBadge` sits on buttons only.
 */
export const expectMarkRule = async (scope: Element) => {
	for (const badge of Array.from(
		scope.querySelectorAll('.teamDiscussionBadge')
	)) {
		await expect(badge.tagName).toBe('BUTTON');
	}
	for (const button of Array.from(scope.querySelectorAll('button'))) {
		await expect(
			button.getAttribute('aria-label') || button.textContent?.trim()
		).toBeTruthy();
	}
	for (const info of Array.from(scope.querySelectorAll('[role="img"]'))) {
		await expect(info.getAttribute('aria-label')).toBeTruthy();
		await expect(info.getAttribute('title')).toBeTruthy();
		if (!info.closest('button')) {
			await expect(getComputedStyle(info).cursor).not.toBe('pointer');
		}
	}
	for (const glyph of Array.from(scope.querySelectorAll('svg, img'))) {
		const named = glyph.closest('[role="img"]');
		const hidden =
			glyph.closest('[aria-hidden="true"]') ||
			(glyph.tagName === 'IMG' && glyph.getAttribute('alt') === '');
		// A glyph is decoration inside a named mark, or hidden itself.
		await expect(
			Boolean(named || hidden || glyph.getAttribute('aria-label'))
		).toBe(true);
	}
};
