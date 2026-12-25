import { encodeUsername } from '../../utils/encryptionHelpers';
import { describe, expect, it } from 'vite-plus/test';
import {
	formatAgencyLine,
	formatAgencyLineWithI18n,
	formatMessagePersonName,
	resolveCaseCardAdvisorName,
	resolveIncomingConsultantNameForAsker,
	resolveOwnConsultantName
} from './messageNameUtils';

// Stand-in for the header's filter (assignedConsultantLabel), which needs a DOM.
const isPublishableCounsellorName = (name: string) =>
	!name.includes('@') && !name.includes('_at_') && !name.startsWith('enc.');

describe('formatMessagePersonName', () => {
	it('prefers the display name over the real name (#1486)', () => {
		expect(
			formatMessagePersonName(
				'sanftes Alpaka Kim',
				'karina.p',
				'Karina',
				'P'
			)
		).toBe('sanftes Alpaka Kim');
	});

	it('keeps anonymous display names untouched', () => {
		expect(formatMessagePersonName('sanftes Alpaka Kim', undefined)).toBe(
			'sanftes Alpaka Kim'
		);
	});

	// #1494: the bubble showed "free bee frankie" while the session list and
	// the chat header showed "free_bee_frankie_821" for the same person.
	it('keeps an advice seeker User-ID in full (#1494)', () => {
		expect(formatMessagePersonName(undefined, 'free_bee_frankie_821')).toBe(
			'free_bee_frankie_821'
		);
	});

	it('keeps a counsellor User-ID in full when no display name is set (#1494)', () => {
		expect(formatMessagePersonName(undefined, 'kweber_4417')).toBe(
			'kweber_4417'
		);
	});

	it('keeps a display name exactly as written', () => {
		expect(formatMessagePersonName('free_bee_frankie_821', undefined)).toBe(
			'free_bee_frankie_821'
		);
	});

	it('leaves user-configured display names with punctuation untouched', () => {
		expect(formatMessagePersonName('Dr. Kim', undefined)).toBe('Dr. Kim');
		expect(formatMessagePersonName('A. Einstein', undefined)).toBe(
			'A. Einstein'
		);
	});

	it('strips matrix domain and @ prefix', () => {
		expect(
			formatMessagePersonName(undefined, '@free_bee_frankie_821:oriso.de')
		).toBe('free_bee_frankie_821');
	});

	it('keeps only the local part of email-style identifiers', () => {
		expect(
			formatMessagePersonName(undefined, 'testuser@example.invalid')
		).toBe('testuser');
	});
});

describe('resolveIncomingConsultantNameForAsker', () => {
	it('prefers the session displayName over Matrix and legal-looking names', () => {
		expect(
			resolveIncomingConsultantNameForAsker({
				sessionConsultantDisplayName: 'sanftes Alpaka Kim',
				matrixDisplayName: 'Karina P',
				eventDisplayName: 'K. Müller',
				username: 'karina.p'
			})
		).toEqual({ displayName: 'sanftes Alpaka Kim' });
	});

	it('does not return firstName or lastName when displayName is set', () => {
		const resolved = resolveIncomingConsultantNameForAsker({
			sessionConsultantDisplayName: 'Beratende Person Kim',
			matrixDisplayName: 'Karina P'
		});
		expect(resolved.firstName).toBeUndefined();
		expect(resolved.lastName).toBeUndefined();
		expect(
			formatMessagePersonName(
				resolved.displayName,
				'karina.p',
				resolved.firstName,
				resolved.lastName
			)
		).toBe('Beratende Person Kim');
	});

	it('falls back to Matrix name, then event name, then username', () => {
		expect(
			resolveIncomingConsultantNameForAsker({
				matrixDisplayName: 'Karina P',
				eventDisplayName: 'K. Müller',
				username: 'karina.p'
			})
		).toEqual({ displayName: 'Karina P' });
		expect(
			resolveIncomingConsultantNameForAsker({
				eventDisplayName: 'K. Müller',
				username: 'karina.p'
			})
		).toEqual({ displayName: 'K. Müller' });
		expect(
			resolveIncomingConsultantNameForAsker({
				username: 'karina.p'
			})
		).toEqual({ displayName: 'karina.p' });
	});
});

describe('resolveIncomingConsultantNameForAsker after a handover (#2934)', () => {
	it('names a sender who is not the case owner by their own name', () => {
		expect(
			resolveIncomingConsultantNameForAsker({
				sessionConsultantDisplayName: 'Counsellor A',
				senderIsAssignedConsultant: false,
				isPublishableName: isPublishableCounsellorName,
				matrixDisplayName: 'Counsellor B'
			})
		).toEqual({ displayName: 'Counsellor B' });
	});

	it('skips login-shaped names and falls back to the neutral label', () => {
		expect(
			resolveIncomingConsultantNameForAsker({
				sessionConsultantDisplayName: 'Counsellor A',
				senderIsAssignedConsultant: false,
				isPublishableName: isPublishableCounsellorName,
				neutralLabel: 'Counsellor',
				matrixDisplayName: 'b.login@example.org',
				eventDisplayName: '@b:example.org',
				username: 'enc.mfxg63s7gezte'
			})
		).toEqual({ displayName: 'Counsellor' });
	});

	// Dev, 11 Dec: the owner had no public name, so the bubble fell through to
	// the Matrix name, the login "mona.simpson_at_trail.ist".
	it('never shows the case owner by login when they have no public name', () => {
		expect(
			resolveIncomingConsultantNameForAsker({
				sessionConsultantDisplayName: '',
				senderIsAssignedConsultant: true,
				isPublishableName: isPublishableCounsellorName,
				neutralLabel: 'Counsellor',
				matrixDisplayName: 'mona.simpson_at_trail.ist',
				eventDisplayName: 'mona.simpson@trail.ist',
				username: 'mona.simpson_at_trail.ist'
			})
		).toEqual({ displayName: 'Counsellor' });
	});

	it('keeps the session name for the case owner', () => {
		expect(
			resolveIncomingConsultantNameForAsker({
				sessionConsultantDisplayName: 'Counsellor A',
				senderIsAssignedConsultant: true,
				matrixDisplayName: 'a_login'
			})
		).toEqual({ displayName: 'Counsellor A' });
	});
});

/*
 * Follow-up to ORISO-Frontend#2963 (review, 11 Dec): a plain login such as
 * "beraterin1" passes the shape filter. A counsellor without a display name
 * has the login as Matrix name, so the advice seeker read it in the bubble.
 */
describe('resolveIncomingConsultantNameForAsker never shows a plain login', () => {
	it('labels the case owner without a public name neutrally', () => {
		expect(
			resolveIncomingConsultantNameForAsker({
				sessionConsultantDisplayName: '',
				senderIsAssignedConsultant: true,
				isPublishableName: isPublishableCounsellorName,
				neutralLabel: 'Counsellor',
				matrixDisplayName: 'beraterin1',
				eventDisplayName: 'beraterin1',
				username: 'beraterin1',
				senderMatrixUserId: '@beraterin1:oriso.invalid'
			})
		).toEqual({ displayName: 'Counsellor' });
	});

	it('labels another sender whose Matrix name is their login neutrally', () => {
		expect(
			resolveIncomingConsultantNameForAsker({
				sessionConsultantDisplayName: 'Frau M.',
				senderIsAssignedConsultant: false,
				isPublishableName: isPublishableCounsellorName,
				neutralLabel: 'Counsellor',
				matrixDisplayName: 'Beraterin2',
				eventDisplayName: 'beraterin2',
				username: 'beraterin2',
				senderMatrixUserId: '@beraterin2:oriso.invalid'
			})
		).toEqual({ displayName: 'Counsellor' });
	});

	it('never falls back to the username of another sender', () => {
		expect(
			resolveIncomingConsultantNameForAsker({
				sessionConsultantDisplayName: 'Frau M.',
				senderIsAssignedConsultant: false,
				isPublishableName: isPublishableCounsellorName,
				neutralLabel: 'Counsellor',
				username: 'beraterin2'
			})
		).toEqual({ displayName: 'Counsellor' });
	});

	it('keeps the public Matrix name of another sender', () => {
		expect(
			resolveIncomingConsultantNameForAsker({
				sessionConsultantDisplayName: 'Frau M.',
				senderIsAssignedConsultant: false,
				isPublishableName: isPublishableCounsellorName,
				neutralLabel: 'Counsellor',
				matrixDisplayName: 'Herr K.',
				username: 'beraterin2',
				senderMatrixUserId: '@beraterin2:oriso.invalid'
			})
		).toEqual({ displayName: 'Herr K.' });
	});
});

describe('resolveOwnConsultantName', () => {
	it('prefers displayName over firstName and lastName', () => {
		expect(
			resolveOwnConsultantName({
				displayName: 'Beratende Person Kim',
				firstName: 'Karina',
				lastName: 'P',
				username: 'karina.p'
			})
		).toEqual({ displayName: 'Beratende Person Kim' });
	});

	it('does not pass firstName or lastName when displayName is set', () => {
		const resolved = resolveOwnConsultantName({
			displayName: 'Beratende Person Kim',
			firstName: 'Karina',
			lastName: 'P',
			username: 'karina.p'
		});
		expect(resolved.firstName).toBeUndefined();
		expect(resolved.lastName).toBeUndefined();
		expect(
			formatMessagePersonName(
				resolved.displayName,
				'karina.p',
				resolved.firstName,
				resolved.lastName
			)
		).toBe('Beratende Person Kim');
	});

	it('falls back to the username before the legal name', () => {
		expect(
			resolveOwnConsultantName({
				firstName: 'Karina',
				lastName: 'P',
				username: 'karina.p'
			})
		).toEqual({ displayName: 'karina.p' });
	});

	it('uses the legal name only when nothing else is known', () => {
		expect(
			resolveOwnConsultantName({ firstName: 'Karina', lastName: 'P' })
		).toEqual({ firstName: 'Karina', lastName: 'P' });
		expect(resolveOwnConsultantName({})).toEqual({});
	});
});

describe('formatAgencyLine', () => {
	it('puts the postcode in front of the counselling centre', () => {
		expect(
			formatAgencyLine({ postcode: '54222', name: 'Caritas Mainz' })
		).toBe('54222 Caritas Mainz');
	});

	it('accepts a numeric postcode from the session payload', () => {
		expect(
			formatAgencyLine({ postcode: 55116, name: 'Caritas Mainz' })
		).toBe('55116 Caritas Mainz');
	});

	/**
	 * Live Chat registers anonymous askers with the placeholder postcode
	 * "00000". Printing it would tell the reader the counselling centre sits in
	 * a place that does not exist, so the name goes out on its own instead.
	 */
	it('drops the anonymous placeholder postcode', () => {
		expect(
			formatAgencyLine({ postcode: '00000', name: 'Caritas Mainz' })
		).toBe('Caritas Mainz');
	});

	it('falls back to the name alone when there is no postcode', () => {
		expect(formatAgencyLine({ name: 'Caritas Mainz' })).toBe(
			'Caritas Mainz'
		);
		expect(
			formatAgencyLine({ postcode: '   ', name: 'Caritas Mainz' })
		).toBe('Caritas Mainz');
	});

	/** No name means no line at all — never a bare postcode with no place. */
	it('returns an empty string without a name', () => {
		expect(formatAgencyLine({ postcode: '54222' })).toBe('');
		expect(formatAgencyLine({})).toBe('');
		expect(formatAgencyLine(null)).toBe('');
		expect(formatAgencyLine(undefined)).toBe('');
	});

	it('trims stray whitespace on both parts', () => {
		expect(
			formatAgencyLine({ postcode: ' 54222 ', name: '  Caritas Mainz ' })
		).toBe('54222 Caritas Mainz');
	});
});

describe('formatAgencyLineWithI18n', () => {
	it('uses the agencies-namespace override for the message subtitle name', () => {
		const translate = (
			keys: [string, string],
			_options: { ns: 'agencies' }
		) => {
			if (keys[0] === 'agency.42.name') {
				return 'Tenant Overlay Caritas';
			}
			return keys[1];
		};
		expect(
			formatAgencyLineWithI18n(
				{ id: 42, postcode: '54222', name: 'Caritas Mainz' },
				translate
			)
		).toBe('54222 Tenant Overlay Caritas');
	});

	it('shows tenant i18n overlay when the API name is empty', () => {
		const translate = (
			keys: [string, string],
			_options: { ns: 'agencies' }
		) => {
			if (keys[0] === 'agency.42.name') {
				return 'Tenant Overlay';
			}
			return keys[1];
		};
		expect(
			formatAgencyLineWithI18n(
				{ id: 42, postcode: '54222', name: '' },
				translate
			)
		).toBe('54222 Tenant Overlay');
	});
});

describe('anonymous User-IDs (#1209)', () => {
	// Humanising these dropped the trailing digits, so every guest in a room
	// rendered as the same bare "anon" and the bubble disagreed with the
	// header and session list, which show the User-ID raw.
	it('keeps a backend-minted anonymous User-ID intact', () => {
		expect(formatMessagePersonName(undefined, 'anon_5')).toBe('anon_5');
		expect(formatMessagePersonName(undefined, 'anon_12')).toBe('anon_12');
	});

	it('keeps two anonymous guests distinguishable', () => {
		expect(formatMessagePersonName(undefined, 'anon_5')).not.toBe(
			formatMessagePersonName(undefined, 'anon_12')
		);
	});

	it('keeps a historical Anonymous-timestamp User-ID intact', () => {
		expect(formatMessagePersonName(undefined, 'Anonymous-1699999999')).toBe(
			'Anonymous-1699999999'
		);
	});

	it('prefers the animal display name once one is set', () => {
		expect(
			formatMessagePersonName('freundliche Katze Mika', 'anon_5')
		).toBe('freundliche Katze Mika');
	});

	it('shows a counsellor User-ID as the chat header does (#1494)', () => {
		expect(formatMessagePersonName(undefined, 'ruhiges_Yak_Kim_234')).toBe(
			'ruhiges_Yak_Kim_234'
		);
	});
});

/**
 * ADR-002 §2 — the published identity is the public display name. The real
 * name used to be checked first in `resolvePreferredName`, so it overrode the
 * display name on every surface, including the chat bubble an advice seeker
 * reads. See OpenResilienceInitiative/ORISO-Frontend#1486.
 */
describe('display name over real name (#1486)', () => {
	it('shows the display name when a real name is present too', () => {
		expect(
			formatMessagePersonName(
				'sanftes Alpaka Kim',
				'karina.p',
				'Karina',
				'Perez'
			)
		).toBe('sanftes Alpaka Kim');
	});

	it('never lets the real name reach the rendered name', () => {
		const rendered = formatMessagePersonName(
			'Beratende Person Kim',
			'karina.p',
			'Karina',
			'Perez'
		);
		expect(rendered).not.toContain('Karina');
		expect(rendered).not.toContain('Perez');
	});

	it('falls back to the identity anchor, not the real name', () => {
		expect(
			formatMessagePersonName(undefined, 'anon_5', 'Karina', 'Perez')
		).toBe('anon_5');
		expect(
			formatMessagePersonName(
				undefined,
				'ruhiges_Yak_Kim_234',
				'Karina',
				'Perez'
			)
		).toBe('ruhiges_Yak_Kim_234');
	});

	it('uses the real name only when there is no name and no anchor at all', () => {
		expect(
			formatMessagePersonName(undefined, undefined, 'Karina', 'Perez')
		).toBe('Karina Perez');
		expect(formatMessagePersonName('   ', '  ', 'Karina', '')).toBe(
			'Karina'
		);
	});

	/**
	 * The three identity layers must agree. The chat header and the session
	 * list resolve an incoming counsellor as `displayName || username`; the
	 * bubble has to land on the same string for the same person.
	 */
	it('agrees with the chat header and the session list', () => {
		const counsellor = {
			displayName: 'sanftes Alpaka Kim',
			username: 'karina.p',
			firstName: 'Karina',
			lastName: 'Perez'
		};
		const headerAndListName = counsellor.displayName || counsellor.username;
		expect(
			formatMessagePersonName(
				counsellor.displayName,
				counsellor.username,
				counsellor.firstName,
				counsellor.lastName
			)
		).toBe(headerAndListName);
	});

	// #1839: a live-chat guest's Matrix name is encoded; "enc mfxg63s7gezte"
	// must never reach the bubble.
	it('decodes an encoded Matrix name instead of humanising it', () => {
		const encoded = encodeUsername('anon_132');
		expect(formatMessagePersonName(encoded)).toBe('anon_132');
		expect(formatMessagePersonName(`@${encoded}:dev.oriso.org`)).toBe(
			'anon_132'
		);
		expect(formatMessagePersonName(undefined, encoded)).toBe('anon_132');
	});

	it('shows a decoded User-ID in full like any other', () => {
		expect(
			formatMessagePersonName(encodeUsername('trout_milan_8303'))
		).toBe('trout_milan_8303');
	});
});

describe('resolveCaseCardAdvisorName', () => {
	it('names the case owner by their configured display name', () => {
		expect(
			resolveCaseCardAdvisorName({
				cardName: ' Frau M. ',
				caseOwnerPublicName: 'Frau M.',
				viewerIsCounsellor: false
			})
		).toBe('Frau M.');
	});

	it('drops a login or made-up name for the advice seeker', () => {
		expect(
			resolveCaseCardAdvisorName({
				cardName: 'beraterin1',
				caseOwnerPublicName: 'Frau M.',
				viewerIsCounsellor: false
			})
		).toBeUndefined();
		expect(
			resolveCaseCardAdvisorName({
				cardName: 'beraterin1',
				viewerIsCounsellor: false
			})
		).toBeUndefined();
	});

	it('keeps the posted name for counsellors', () => {
		expect(
			resolveCaseCardAdvisorName({
				cardName: 'beraterin1',
				viewerIsCounsellor: true
			})
		).toBe('beraterin1');
	});
});
