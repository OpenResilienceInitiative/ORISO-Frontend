import { describe, expect, it } from 'vite-plus/test';
import { toRegistrationUsername } from '../components/registration/accountData/registrationUsername';
import { generatePseudonym } from './anonName/engine';
import {
	isLegacyGuestLoginLabel,
	pickPersonName,
	resolvePersonName
} from './anonymousChatDisplayName';
import { encodeUsername } from './encryptionHelpers';

/* ORISO-Frontend#2347: the prefix only decides which label to show, never
   whether someone is a guest. */
describe('isLegacyGuestLoginLabel', () => {
	it.each(['anon_12', 'Anonymous-1700000000000', '  anon_5  '])(
		'recognises the historical guest login %s',
		(label) => {
			expect(isLegacyGuestLoginLabel(label)).toBe(true);
		}
	);

	it('does not flag a rolled animal User-ID', () => {
		const handle = toRegistrationUsername(generatePseudonym('de'));
		expect(isLegacyGuestLoginLabel(handle)).toBe(false);
	});

	it.each(['anonymous_reader', 'Anonymus', 'anon', '', undefined, null])(
		'does not flag %s',
		(label) => {
			expect(isLegacyGuestLoginLabel(label)).toBe(false);
		}
	);
});

/* Frank, 4 Dec 2026: no "Anon" anywhere. A person is shown by the username
   (the User-ID handle); a display name may stand over it, but no placeholder
   ever replaces it. Legacy anon_N logins are real usernames and show as such. */
describe('resolvePersonName', () => {
	it('shows the chosen display name over the username', () => {
		expect(
			resolvePersonName({
				username: 'anon_12',
				displayName: 'freundliche Katze Mika'
			})
		).toBe('freundliche Katze Mika');
	});

	it('shows a rolled User-ID as it is', () => {
		const handle = toRegistrationUsername(generatePseudonym('de'));
		expect(resolvePersonName({ username: handle })).toBe(handle);
	});

	it('shows robbe_aven_9676 when there is no display name', () => {
		expect(resolvePersonName({ username: 'robbe_aven_9676' })).toBe(
			'robbe_aven_9676'
		);
	});

	it.each(['anon_12', 'Anonymous-1700000000000'])(
		'shows the legacy login %s itself instead of a placeholder',
		(username) => {
			expect(resolvePersonName({ username })).toBe(username);
		}
	);

	it('prefers a real username over a display name that is only a legacy login', () => {
		expect(
			resolvePersonName({
				username: 'robbe_aven_9676',
				displayName: 'anon_3'
			})
		).toBe('robbe_aven_9676');
	});

	it('decodes an encoded username', () => {
		expect(
			resolvePersonName({ username: encodeUsername('robbe_aven_9676') })
		).toBe('robbe_aven_9676');
	});

	it('uses the fallback display name before the username', () => {
		expect(
			resolvePersonName({ username: 'robbe_aven_9676' }, 'Robbe Aven')
		).toBe('Robbe Aven');
	});

	it.each(['kim@example.org', '@robbe:oriso.test', 'kim_at_example.org'])(
		'never shows the account handle %s',
		(username) => {
			expect(resolvePersonName({ username })).toBe(null);
		}
	);

	it('returns null when there is no name at all', () => {
		expect(resolvePersonName(null)).toBe(null);
		expect(resolvePersonName({ username: '  ' })).toBe(null);
	});
});

describe('pickPersonName', () => {
	it('takes the first readable name, skipping handles and empties', () => {
		expect(
			pickPersonName([
				undefined,
				'kim@example.invalid',
				'',
				'robbe_aven_9676'
			])
		).toBe('robbe_aven_9676');
	});

	it('lets a legacy login lose to any later real name', () => {
		expect(pickPersonName(['anon_3', 'robbe_aven_9676'])).toBe(
			'robbe_aven_9676'
		);
	});

	it('keeps a legacy login when it is all there is', () => {
		expect(pickPersonName(['@anon_3:oriso.test', 'anon_3'])).toBe('anon_3');
	});

	it('returns null for nothing readable', () => {
		expect(pickPersonName([null, 'enc.!!!!'])).toBe(null);
	});
});
