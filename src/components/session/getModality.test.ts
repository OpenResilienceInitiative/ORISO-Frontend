import { describe, expect, it } from 'vite-plus/test';
import { ListItemInterface } from '../../globalState/interfaces/SessionsDataInterface';
import { toRegistrationUsername } from '../registration/accountData/registrationUsername';
import { generatePseudonym } from '../../utils/anonName/engine';
import { getModality, getModalityIfKnown, Modality } from './getModality';

const asItem = (partial: unknown): ListItemInterface =>
	partial as ListItemInterface;

describe('getModality', () => {
	it('classifies an anonymous session as LIVE_CHAT', () => {
		const item = asItem({ session: { registrationType: 'ANONYMOUS' } });
		expect(getModality(item)).toBe(Modality.LIVE_CHAT);
	});

	it('keeps the legacy anonymous-postcode fallback when the registration type is missing', () => {
		const item = asItem({ session: { postcode: 0 } });
		expect(getModality(item)).toBe(Modality.LIVE_CHAT);
	});

	/* Follow-up to the ORISO-Frontend#3002 review: direct-link and invite-link
	   accounts register with the placeholder postcode 00000 too. Without a
	   backend conversationType, an explicit REGISTERED wins over that postcode,
	   as in the backend's own default (SessionService.saveSession). */
	it.each([['00000'], [0], ['0']])(
		'classifies a registered account with postcode %s and no conversationType as AGENCY_COUNSELLING',
		(postcode) => {
			const listItem = asItem({
				session: { registrationType: 'REGISTERED', postcode }
			});
			const activeSession = {
				item: { registrationType: 'REGISTERED', postcode },
				isSession: true
			} as unknown as Parameters<typeof getModality>[0];
			expect(getModality(listItem)).toBe(Modality.AGENCY_COUNSELLING);
			expect(getModality(activeSession)).toBe(
				Modality.AGENCY_COUNSELLING
			);
		}
	);

	it('still classifies an anonymous guest with postcode 00000 and no conversationType as LIVE_CHAT', () => {
		const listItem = asItem({
			session: { registrationType: 'ANONYMOUS', postcode: '00000' }
		});
		const activeSession = {
			item: { registrationType: 'ANONYMOUS', postcode: '00000' },
			isSession: true
		} as unknown as Parameters<typeof getModality>[0];
		expect(getModality(listItem)).toBe(Modality.LIVE_CHAT);
		expect(getModality(activeSession)).toBe(Modality.LIVE_CHAT);
	});

	it('still lets an explicit LIVE_CHAT conversationType win for a registered 00000 session', () => {
		const item = asItem({
			session: {
				registrationType: 'REGISTERED',
				postcode: '00000',
				conversationType: 'LIVE_CHAT'
			}
		});
		expect(getModality(item)).toBe(Modality.LIVE_CHAT);
	});

	/* ORISO-Frontend#2347: anonymity comes from the session's registration
	   type, never from the shape of the username. */
	it('treats a guest with a rolled animal User-ID as LIVE_CHAT by its registration type', () => {
		const handle = toRegistrationUsername(generatePseudonym('de'));
		const activeSession = {
			item: { registrationType: 'ANONYMOUS', postcode: 10115 },
			user: { username: handle },
			isGroup: false,
			isSession: true
		};

		expect(handle).not.toMatch(/^(anon_|Anonymous-)/);
		expect(getModality(activeSession)).toBe(Modality.LIVE_CHAT);
	});

	it('still treats a legacy anon_N guest as LIVE_CHAT', () => {
		const item = asItem({
			session: {
				registrationType: 'ANONYMOUS',
				postcode: 10115,
				askerUserName: 'anon_12'
			},
			user: { username: 'anon_12' }
		});

		expect(getModality(item)).toBe(Modality.LIVE_CHAT);
	});

	it.each(['anon_fan', 'anonymous_reader', 'Anonymous-Club'])(
		'does not treat a registered user named %s as LIVE_CHAT',
		(username) => {
			const activeSession = {
				item: {
					registrationType: 'REGISTERED',
					postcode: 10115,
					askerUserName: username
				},
				user: { username },
				isGroup: false,
				isSession: true
			};

			expect(getModality(activeSession)).toBe(
				Modality.AGENCY_COUNSELLING
			);
		}
	);

	it('classifies a registered session as AGENCY_COUNSELLING', () => {
		const item = asItem({ session: { registrationType: 'REGISTERED' } });
		expect(getModality(item)).toBe(Modality.AGENCY_COUNSELLING);
	});

	it('classifies a team session as INTERNAL_GROUP even when registered', () => {
		const item = asItem({
			session: { registrationType: 'REGISTERED', teamSession: true }
		});
		expect(getModality(item)).toBe(Modality.INTERNAL_GROUP);
	});

	it('classifies a non-repetitive group chat as INTERNAL_GROUP', () => {
		const item = asItem({ chat: { repetitive: false } });
		expect(getModality(item)).toBe(Modality.INTERNAL_GROUP);
	});

	it('classifies a repetitive group chat as SELF_HELP', () => {
		const item = asItem({ chat: { repetitive: true } });
		expect(getModality(item)).toBe(Modality.SELF_HELP);
	});

	it('classifies a one-occurrence Series as SELF_HELP', () => {
		const item = asItem({
			chat: { repetitive: false, repeatCount: 1 }
		});
		expect(getModality(item)).toBe(Modality.SELF_HELP);
	});

	it('prefers an explicit backend conversationType over the heuristic', () => {
		// looks like AGENCY_COUNSELLING by heuristic, but the backend says LIVE_CHAT
		const item = asItem({
			session: {
				registrationType: 'REGISTERED',
				conversationType: 'LIVE_CHAT'
			}
		});
		expect(getModality(item)).toBe(Modality.LIVE_CHAT);
	});

	it('prefers an explicit modality on the active-session shape over conflicting legacy fields', () => {
		const activeSession = {
			item: {
				conversationType: 'LIVE_CHAT',
				registrationType: 'REGISTERED',
				postcode: 10115
			},
			isGroup: false,
			isSession: true
		};

		expect(getModality(activeSession)).toBe(Modality.LIVE_CHAT);
	});

	it('does not disguise an unknown explicit conversationType as a legacy modality', () => {
		const item = asItem({
			session: {
				registrationType: 'ANONYMOUS',
				conversationType: 'NONSENSE'
			}
		});
		expect(getModalityIfKnown(item)).toBeUndefined();
	});

	it('defaults to AGENCY_COUNSELLING for an empty/unknown item', () => {
		expect(getModality(asItem({}))).toBe(Modality.AGENCY_COUNSELLING);
	});
});
