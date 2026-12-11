// @vitest-environment oriso-jsdom
import { describe, expect, it } from 'vite-plus/test';
import { publishableCounsellorTitle } from './assignedConsultantLabel';

const translate = (key: string) => key;

/*
 * ORISO-Frontend#2934 (Dev, 11 Dec): the advice seeker's case list showed the
 * counsellor's login ("jacqueline.bouvier_at_trail.ist") as the case title.
 * The list follows the chat header: a public name, otherwise the neutral label.
 */
describe('publishableCounsellorTitle', () => {
	it('prefers the public display name', () => {
		expect(
			publishableCounsellorTitle(
				{
					displayName: 'Frau M.',
					username: 'jacqueline.bouvier_at_trail.ist'
				},
				translate
			)
		).toBe('Frau M.');
	});

	it('never shows an e-mail-shaped login', () => {
		expect(
			publishableCounsellorTitle(
				{
					displayName: null,
					username: 'jacqueline.bouvier_at_trail.ist'
				},
				translate
			)
		).toBe('consultant.assignedLabel');
	});

	it('keeps a plain username that is not a login in disguise', () => {
		expect(
			publishableCounsellorTitle(
				{ displayName: '', username: 'karina.p' },
				translate
			)
		).toBe('karina.p');
	});
});
