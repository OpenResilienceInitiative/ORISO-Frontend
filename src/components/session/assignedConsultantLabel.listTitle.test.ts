// @vitest-environment oriso-jsdom
import { describe, expect, it } from 'vite-plus/test';
import { AUTHORITIES } from '../../globalState';
import {
	publishableCounsellorTitle,
	resolveAssignedConsultantLabel
} from './assignedConsultantLabel';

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

	/*
	 * Follow-up to ORISO-Frontend#2963 (review, 11 Dec): a plain login such as
	 * "beraterin1" or "karina.p" is still a login. The advice seeker reads the
	 * counsellor's configured display name or the neutral label, never the
	 * username.
	 */
	it('never shows a plain username as the case title', () => {
		expect(
			publishableCounsellorTitle(
				{ displayName: '', username: 'karina.p' },
				translate
			)
		).toBe('consultant.assignedLabel');
		expect(
			publishableCounsellorTitle(
				{ displayName: null, username: 'beraterin1' },
				translate
			)
		).toBe('consultant.assignedLabel');
	});

	it('rejects a display name that is only the login again', () => {
		expect(
			publishableCounsellorTitle(
				{ displayName: 'Beraterin1', username: 'beraterin1' },
				translate
			)
		).toBe('consultant.assignedLabel');
	});
});

describe('resolveAssignedConsultantLabel (chat header)', () => {
	const asker = {
		userRoles: ['USER'],
		grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT]
	} as any;
	const session = (consultant: Record<string, unknown>) =>
		({
			isSession: true,
			isGroup: false,
			item: { conversationType: 'AGENCY_COUNSELLING' },
			consultant
		}) as any;

	it('shows the configured display name', () => {
		expect(
			resolveAssignedConsultantLabel(
				session({ displayName: 'Frau M.', username: 'beraterin1' }),
				asker,
				translate
			)
		).toBe('Frau M.');
	});

	it('never shows a plain login in the header', () => {
		expect(
			resolveAssignedConsultantLabel(
				session({ displayName: '', username: 'beraterin1' }),
				asker,
				translate
			)
		).toBe('consultant.assignedLabel');
	});
});
