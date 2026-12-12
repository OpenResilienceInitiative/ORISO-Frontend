// @vitest-environment oriso-jsdom
import { describe, expect, it } from 'vite-plus/test';
import {
	isCounsellorLogin,
	maskCounsellorLogins
} from './maskCounsellorLogins';
import { encodeUsername } from './encryptionHelpers';

/*
 * ORISO-Frontend#2934 (Frank, 11 Dec): handover cards stored before the fix
 * still name the counsellor by login. The stored data stays as it is; what
 * the advice seeker reads replaces the login with the display name or the
 * neutral label, in the language the card was written in.
 */
describe('maskCounsellorLogins', () => {
	it('replaces a login at the start of a sentence with the neutral label', () => {
		expect(
			maskCounsellorLogins(
				'Ihre bisherige Beratungsperson ist vorübergehend abwesend. mona.simpson_at_trail.ist übernimmt in dieser Zeit Ihre Beratung.',
				{ language: 'de' }
			)
		).toBe(
			'Ihre bisherige Beratungsperson ist vorübergehend abwesend. Eine andere Beratungsperson übernimmt in dieser Zeit Ihre Beratung.'
		);
	});

	it('lowercases the neutral label inside a sentence', () => {
		expect(
			maskCounsellorLogins(
				'Ab jetzt berät Sie jacqueline.bouvier_at_trail.ist weiter.',
				{ language: 'de' }
			)
		).toBe('Ab jetzt berät Sie eine andere Beratungsperson weiter.');
	});

	it('uses the display name when the login belongs to the named counsellor', () => {
		expect(
			maskCounsellorLogins(
				'Du hast einem zeitlich begrenzten Einblick zugestimmt. herb.powell_at_trail.ist kann diese Sitzung für 3 Stunden lesen.',
				{
					language: 'de',
					knownCounsellors: [
						{
							username: 'herb.powell_at_trail.ist',
							displayName: 'Herr P.'
						}
					]
				}
			)
		).toBe(
			'Du hast einem zeitlich begrenzten Einblick zugestimmt. Herr P. kann diese Sitzung für 3 Stunden lesen.'
		);
	});

	it('never uses a display name that is itself a login', () => {
		expect(
			maskCounsellorLogins('herb.powell_at_trail.ist kann lesen.', {
				language: 'de',
				knownCounsellors: [
					{
						username: 'herb.powell_at_trail.ist',
						displayName: 'herb.powell_at_trail.ist'
					}
				]
			})
		).toBe('Eine andere Beratungsperson kann lesen.');
	});

	it('masks a Matrix ID with its "@" but keeps a plain e-mail address and times', () => {
		expect(
			maskCounsellorLogins(
				'Write to beratung@caritas-musterstadt.de at @10:30. @mona.simpson_at_trail.ist:dev.oriso.org reads along.',
				{ language: 'en' }
			)
		).toBe(
			'Write to beratung@caritas-musterstadt.de at @10:30. Another counsellor reads along.'
		);
	});

	it('finds the display name through the encoded username and the Matrix ID', () => {
		const encoded = encodeUsername('herb.powell@trail.ist');
		const mask = {
			language: 'de',
			knownCounsellors: [
				{
					username: encoded,
					displayName: 'Herr P.',
					matrixUserId: '@herb.powell_at_trail.ist:dev.oriso.org'
				}
			]
		};
		expect(
			maskCounsellorLogins('herb.powell_at_trail.ist kann lesen.', mask)
		).toBe('Herr P. kann lesen.');
	});

	it("masks a known counsellor's plain login as a whole word only", () => {
		const mask = {
			language: 'de',
			knownCounsellors: [{ username: 'beraterin1', displayName: '' }]
		};
		expect(
			maskCounsellorLogins(
				'beraterin1 übernimmt. beraterin12 nicht.',
				mask
			)
		).toBe('Eine andere Beratungsperson übernimmt. beraterin12 nicht.');
	});

	it('keeps German quotes around a masked login', () => {
		expect(
			maskCounsellorLogins('„mona_at_trail.ist“ übernimmt.', {
				language: 'de'
			})
		).toBe('„Eine andere Beratungsperson“ übernimmt.');
	});

	it('writes the neutral label in the card language, German by default', () => {
		expect(
			maskCounsellorLogins('mona.simpson_at_trail.ist prend le relais.', {
				language: 'fr'
			})
		).toBe('Une autre personne consultante prend le relais.');
		expect(
			maskCounsellorLogins('mona.simpson_at_trail.ist übernimmt.', {})
		).toBe('Eine andere Beratungsperson übernimmt.');
	});

	it('leaves text without a login unchanged', () => {
		const text = 'Ihre Beratungsperson Frau M. ist wieder für Sie da.';
		expect(maskCounsellorLogins(text, { language: 'de' })).toBe(text);
		expect(maskCounsellorLogins('', { language: 'de' })).toBe('');
	});

	// CodeRabbit on #2972.
	it('masks the counsellor\'s Matrix ID without "_at_" but keeps "@10:30"', () => {
		expect(
			maskCounsellorLogins(
				'@karina.p:oriso.invalid übernimmt um @10:30.',
				{
					language: 'de',
					knownCounsellors: [{ username: 'karina.p@oriso.invalid' }]
				}
			)
		).toBe('Eine andere Beratungsperson übernimmt um @10:30.');
		// A login-shaped Matrix ID also on a server without a dot.
		expect(
			maskCounsellorLogins('@mona_at_trail.ist:server übernimmt.', {
				language: 'de'
			})
		).toBe('Eine andere Beratungsperson übernimmt.');
	});

	it('leaves an e-mail address whose local part contains "_at_" intact', () => {
		expect(
			maskCounsellorLogins('Contact help_at_home.team@example.org.', {
				language: 'en'
			})
		).toBe('Contact help_at_home.team@example.org.');
		expect(
			maskCounsellorLogins('Contact help_at_home.team+tag@example.org.', {
				language: 'en'
			})
		).toBe('Contact help_at_home.team+tag@example.org.');
		// Also when that login is a known counsellor's: a dot inside an
		// address is not the end of the login.
		expect(
			maskCounsellorLogins('Contact help_at_home.team.tag@example.org.', {
				language: 'en',
				knownCounsellors: [{ username: 'help_at_home.team' }]
			})
		).toBe('Contact help_at_home.team.tag@example.org.');
		expect(
			maskCounsellorLogins('beraterin1.privat@example.org schreibt.', {
				language: 'de',
				knownCounsellors: [{ username: 'beraterin1' }]
			})
		).toBe('beraterin1.privat@example.org schreibt.');
		// The standalone login is still masked, also before punctuation.
		expect(
			maskCounsellorLogins('Ask help_at_home.team, please.', {
				language: 'en'
			})
		).toBe('Ask another counsellor, please.');
	});

	it("does not give one counsellor's name to a login with another domain", () => {
		expect(
			maskCounsellorLogins('mona_at_beta.org übernimmt.', {
				language: 'de',
				knownCounsellors: [
					{ username: 'mona_at_alpha.org', displayName: 'Frau A.' }
				]
			})
		).toBe('Eine andere Beratungsperson übernimmt.');
	});
});

/* Code review (xhigh) on #2972. */
describe('maskCounsellorLogins — review findings', () => {
	it('stays fast on a long crafted notice', () => {
		const crafted = [
			',_at_'.repeat(4000),
			'a_at_'.repeat(4000),
			`${',_at_'.repeat(100)} `.repeat(40),
			`${'a_at_'.repeat(100)} `.repeat(40)
		];
		const started = performance.now();
		for (const text of crafted) {
			maskCounsellorLogins(text, {
				language: 'de',
				knownCounsellors: [{ username: 'beraterin1' }]
			});
		}
		expect(performance.now() - started).toBeLessThan(1000);
	});

	it("masks the counsellor's login when it is a literal e-mail address", () => {
		expect(
			maskCounsellorLogins(
				'mona.simpson@trail.ist übernimmt. Fragen an beratung@caritas.de.',
				{
					language: 'de',
					knownCounsellors: [{ username: 'mona.simpson@trail.ist' }]
				}
			)
		).toBe(
			'Eine andere Beratungsperson übernimmt. Fragen an beratung@caritas.de.'
		);
	});

	it('masks the plain login of an encoded or Matrix-only counsellor', () => {
		const text = 'karina.p kann diese Sitzung für 3 Stunden lesen.';
		const masked =
			'Eine andere Beratungsperson kann diese Sitzung für 3 Stunden lesen.';
		expect(
			maskCounsellorLogins(text, {
				language: 'de',
				knownCounsellors: [
					{ username: encodeUsername('karina.p@oriso.invalid') }
				]
			})
		).toBe(masked);
		expect(
			maskCounsellorLogins(text, {
				language: 'de',
				knownCounsellors: [{ matrixUserId: '@karina.p:oriso.invalid' }]
			})
		).toBe(masked);
	});

	it('replaces only the login, not the words joined to it', () => {
		const mask = { language: 'de' };
		expect(
			maskCounsellorLogins('Hallo,mona_at_trail.ist übernimmt.', mask)
		).toBe('Hallo,eine andere Beratungsperson übernimmt.');
		expect(
			maskCounsellorLogins('mona_at_trail.ist—übernimmt heute.', mask)
		).toBe('Eine andere Beratungsperson—übernimmt heute.');
		expect(maskCounsellorLogins('Name:mona_at_trail.ist', mask)).toBe(
			'Name:eine andere Beratungsperson'
		);
	});

	it('does not rewrite an ordinary word that differs from the login in case', () => {
		expect(
			maskCounsellorLogins(
				'Ihr Berater ist abwesend. berater übernimmt.',
				{
					language: 'de',
					knownCounsellors: [{ username: 'berater' }]
				}
			)
		).toBe(
			'Ihr Berater ist abwesend. Eine andere Beratungsperson übernimmt.'
		);
	});

	it('leaves a Matrix ID that is not a counsellor login as it is', () => {
		const text =
			'@asker42:oriso.org hat den Chat verlassen. Siehe https://matrix.to/#/@team:caritas.de.';
		expect(maskCounsellorLogins(text, { language: 'de' })).toBe(text);
	});
});

describe('isCounsellorLogin', () => {
	it('recognises a plain login, an encoded one and its local part', () => {
		const mask = {
			knownCounsellors: [
				{
					username: encodeUsername('selma.bouvier@trail.ist'),
					matrixUserId: '@selma.bouvier_at_trail.ist:dev.oriso.org'
				},
				{ username: 'beratung42' }
			]
		};
		expect(isCounsellorLogin('selma.bouvier', mask)).toBe(true);
		expect(isCounsellorLogin('Selma.Bouvier@trail.ist', mask)).toBe(true);
		expect(isCounsellorLogin('beratung42', mask)).toBe(true);
		expect(isCounsellorLogin('Frau S.', mask)).toBe(false);
	});
});
