// @vitest-environment oriso-jsdom
import { describe, expect, it } from 'vite-plus/test';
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

	// Review on #2963 (Frank, 11 Dec): a plain login such as "beraterin1" is
	// still a login. Only a public display name is shown.
	it('never shows a plain login either', () => {
		expect(
			publishableCounsellorTitle(
				{ displayName: '', username: 'beraterin1' },
				translate
			)
		).toBe('consultant.assignedLabel');
	});
});

describe('resolveAssignedConsultantLabel (chat header)', () => {
	const askerOneOnOne = (consultant: Record<string, unknown>) =>
		({
			isSession: true,
			isGroup: false,
			item: { id: 5 },
			consultant
		}) as never;
	const asker = {
		userId: 'asker',
		userRoles: ['user'],
		grantedAuthorities: ['AUTHORIZATION_USER_DEFAULT']
	} as never;

	it('shows the public display name', () => {
		expect(
			resolveAssignedConsultantLabel(
				askerOneOnOne({
					displayName: 'Frau M.',
					username: 'beraterin1'
				}),
				asker,
				translate
			)
		).toBe('Frau M.');
	});

	it('never shows a plain login', () => {
		const label = resolveAssignedConsultantLabel(
			askerOneOnOne({ displayName: '', username: 'beraterin1' }),
			asker,
			translate
		);
		expect(label).toBe('consultant.assignedLabel');
	});
});
