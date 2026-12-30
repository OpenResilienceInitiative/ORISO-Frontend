// @vitest-environment node
import { describe, expect, it } from 'vite-plus/test';
import { isCallProofPage } from './callHarnessPage';

describe('isCallProofPage (#2908)', () => {
	it('knows every ORISO-ElementCall proof page by its title', () => {
		for (const title of [
			'ORISO group stage — visual proof',
			'ORISO one-to-one call — visual proof',
			// Call glass says "every surface, every look", not "visual proof".
			'ORISO call glass — every surface, every look'
		])
			expect(
				isCallProofPage(`<!doctype html><head><title>${title}</title>`)
			).toBe(true);
	});

	it('does not take the dev server fallback page for a proof page', () => {
		expect(
			isCallProofPage(
				'<!doctype html><head><title>@storybook/core - Storybook</title>'
			)
		).toBe(false);
		expect(isCallProofPage('')).toBe(false);
	});
});
