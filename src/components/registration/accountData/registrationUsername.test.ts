import { describe, expect, it } from 'vite-plus/test';
import fs from 'node:fs';
import {
	isRegistrationUsernameOf,
	toRegistrationUsername
} from './registrationUsername';
import { LANGUAGE_DATA } from '../../../utils/anonName/data';
import { animalFileOfAskerName } from '../../../utils/askerName';
import {
	REGISTRATION_DATA_VALIDATION,
	USERNAME_MAX_LENGTH
} from '../registrationDataValidation';
import {
	generatePseudonym,
	Pseudonym,
	SUPPORTED
} from '../../../utils/anonName/engine';

const identity = (partial: Partial<Pseudonym>): Pseudonym => ({
	displayName: 'freundliche Katze Mika',
	avatar: { file: 'cat.svg', bg: '#FFB3BA', iconColor: '#1a1a1a' },
	animalLabel: 'Katze',
	name: 'Mika',
	...partial
});

describe('toRegistrationUsername', () => {
	it('builds the handle from animal + name, dropping the adjective', () => {
		expect(toRegistrationUsername(identity({}))).toMatch(
			/^katze_mika_\d{4}$/
		);
	});

	it('never exceeds the backend username limit', () => {
		const longest = identity({
			animalLabel: 'Meerschweinchen',
			name: 'Dominique',
			displayName: 'sanftmütige Meerschweinchen Dominique'
		});
		for (let i = 0; i < 200; i++) {
			expect(toRegistrationUsername(longest).length).toBeLessThanOrEqual(
				USERNAME_MAX_LENGTH
			);
		}
	});

	it('passes the frontend username validation for every language', () => {
		for (const lang of SUPPORTED) {
			for (let i = 0; i < 50; i++) {
				const username = toRegistrationUsername(
					generatePseudonym(lang)
				);
				expect(
					REGISTRATION_DATA_VALIDATION.username.validation(username),
					`invalid username "${username}" (${lang})`
				).toBe(true);
			}
		}
	});

	it('handles multi-word animal labels', () => {
		const username = toRegistrationUsername(
			identity({
				animalLabel: 'Guinea Pig',
				name: 'Charlie',
				displayName: 'gentle Guinea Pig Charlie'
			})
		);
		expect(username).toMatch(/^guinea_pig_charlie_\d{4}$/);
	});

	it('never emits a trailing underscore before the numeric suffix', () => {
		for (const lang of SUPPORTED) {
			for (let i = 0; i < 50; i++) {
				const username = toRegistrationUsername(
					generatePseudonym(lang)
				);
				expect(username).not.toMatch(/__\d{4}$/);
			}
		}
	});

	it('falls back to a valid handle for legacy drafts without structured parts', () => {
		const legacy = {
			displayName: 'freundliche Katze Mika',
			avatar: { file: 'cat.svg', bg: '#FFB3BA', iconColor: '#1a1a1a' }
		} as Pseudonym;
		const username = toRegistrationUsername(legacy);
		expect(username.length).toBeLessThanOrEqual(USERNAME_MAX_LENGTH);
		expect(REGISTRATION_DATA_VALIDATION.username.validation(username)).toBe(
			true
		);
	});

	/* German spells its umlauts out when it cannot draw the dots: Löwe is
	   loewe, not lowe (Frank, 2026-09-10). The live chat's door shows this
	   string to the guest, so a swallowed umlaut is a visible typo. */
	it('spells out umlauts instead of stripping them', () => {
		const built = toRegistrationUsername({
			displayName: 'stiller Löwe Shin',
			animalLabel: 'Löwe',
			name: 'Shin'
		} as never);
		expect(built).toMatch(/^loewe_shin_\d{4}$/);

		expect(
			toRegistrationUsername({
				displayName: 'kleiner Käfer Uli',
				animalLabel: 'Käfer',
				name: 'Uli'
			} as never)
		).toMatch(/^kaefer_uli_\d{4}$/);

		expect(
			toRegistrationUsername({
				displayName: 'weiße Möwe Bo',
				animalLabel: 'Möwe',
				name: 'Straße'
			} as never)
		).toMatch(/^moewe_strasse_\d{4}$/);
	});
});

describe('Cyrillic given names (#1849, Frank 14 Dec)', () => {
	it('spells a Cyrillic given name in Latin letters in the User-ID', () => {
		const zhenya = identity({
			displayName: 'Нежная Ласточка Женя',
			avatar: {
				file: 'swallow.svg',
				bg: '#FFB3BA',
				iconColor: '#1a1a1a'
			},
			animalLabel: 'Ласточка',
			name: 'Женя'
		});
		expect(toRegistrationUsername(zhenya)).toMatch(
			/^swallow_zhenya_\d{4}$/
		);
		expect(toRegistrationUsername({ ...zhenya, name: 'Валя' })).toMatch(
			/^swallow_valya_\d{4}$/
		);
	});

	it('keeps the Cyrillic display name for the optional name field', () => {
		const zhenya = identity({
			displayName: 'Нежная Ласточка Женя',
			animalLabel: 'Ласточка',
			name: 'Женя'
		});
		toRegistrationUsername(zhenya);
		expect(zhenya.displayName).toBe('Нежная Ласточка Женя');
	});

	it('puts every given name of every language into the User-ID', () => {
		const missing = Object.entries(LANGUAGE_DATA).flatMap(([lang, data]) =>
			data.names
				.filter(
					(name) =>
						!/^katze_[a-z0-9_]+_\d{4}$/.test(
							toRegistrationUsername(
								identity({ animalLabel: 'Katze', name })
							)
						)
				)
				.map((name) => `${lang}:${name}`)
		);
		expect(missing).toEqual([]);
	});
});

describe('every name type has its icon (#1849)', () => {
	// The username is the one name of an advice seeker, and every surface
	// reads the animal back from it (ADR "One name for the advice seeker").
	// A generated name whose animal cannot be read back gets an animal
	// derived from the id instead: a different face than the one chosen.
	const cases = Object.entries(LANGUAGE_DATA).flatMap(([lang, data]) =>
		data.groups.flatMap((group) =>
			group.animals.map((animal) => ({ lang, animal, names: data.names }))
		)
	);

	it.each(cases)(
		'$lang: "$animal.label" names $animal.svg in the username, with every given name',
		({ animal, names }) => {
			const wrong = names.flatMap((name) => {
				const username = toRegistrationUsername({
					displayName: `${animal.label} ${name}`,
					// A different avatar: the word must come from the label.
					avatar: {
						file: 'yak.svg',
						bg: '#000000',
						iconColor: '#ffffff'
					},
					animalLabel: animal.label,
					name
				});
				return animalFileOfAskerName(username) === animal.svg
					? []
					: [username];
			});
			expect(wrong).toEqual([]);
		}
	);

	it('ships a drawing for every animal of every language', () => {
		const shipped = new Set(fs.readdirSync('public/static/anon-animals'));
		const missing = cases
			.map(({ animal }) => animal.svg)
			.filter((file) => !shipped.has(file));
		expect(missing).toEqual([]);
	});
});

describe('geometry names (ORISO-Admin#1527)', () => {
	it('builds the User-ID from colour + shape and the number of the display name', async () => {
		const { generateGeometryPseudonym } = await import(
			'../../../utils/anonName/setNames'
		);
		for (const lang of ['de', 'en', 'fr', 'es', 'ru', 'uk']) {
			const identity = generateGeometryPseudonym(lang);
			const username = toRegistrationUsername(identity);
			expect(username).toBe(
				`${identity.usernameWords?.join('_')}_${identity.suffix}`
			);
			expect(identity.displayName.endsWith(` ${identity.suffix}`)).toBe(
				true
			);
			expect(isRegistrationUsernameOf(identity, username)).toBe(true);
			expect(username).toMatch(/^[a-z_]+_[1-9]\d{3}$/);
		}
	});
});

describe('persons names (ORISO-Admin#1527)', () => {
	it('is colour + Latin given name + number', async () => {
		const { personsPseudonym, GEOMETRY_COLOURS } = await import(
			'../../../utils/anonName/setNames'
		);
		const blue = GEOMETRY_COLOURS.find((c) => c.key === 'blue');
		if (!blue) throw new Error('fixture blue');
		const de = personsPseudonym('de', blue, 'Mika');
		expect(toRegistrationUsername(de)).toBe(`blau_mika_${de.suffix}`);
		const ru = personsPseudonym('ru', blue, 'Женя');
		expect(toRegistrationUsername(ru)).toBe(`blue_zhenya_${ru.suffix}`);
	});
});
