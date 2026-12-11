// @vitest-environment oriso-jsdom
import { describe, expect, it } from 'vite-plus/test';
import { maskCounsellorLogins } from './maskCounsellorLogins';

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

	it('also masks a plain e-mail address and a Matrix ID', () => {
		expect(
			maskCounsellorLogins(
				'anna@caritas.example takes over. Also @mona.simpson_at_trail.ist:dev.oriso.org reads along.',
				{ language: 'en' }
			)
		).toBe(
			'Another counsellor takes over. Also another counsellor reads along.'
		);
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
});
