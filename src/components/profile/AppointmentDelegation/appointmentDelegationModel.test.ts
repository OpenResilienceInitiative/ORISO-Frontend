import { describe, expect, it } from 'vitest';
import {
	addSelected,
	DEFAULT_APPOINTMENT_DELEGATION_RULE,
	delegatesFor,
	removeSelected,
	ruleForCentre,
	toggleException,
	withMode
} from './appointmentDelegationModel';
import de from '../../../resources/i18n/de/common.json';
import deInformal from '../../../resources/i18n/de@informal/common.json';
import en from '../../../resources/i18n/en/common.json';
import fr from '../../../resources/i18n/fr/common.json';
import ru from '../../../resources/i18n/ru/common.json';
import ti from '../../../resources/i18n/ti/common.json';
import tr from '../../../resources/i18n/tr/common.json';

const colleagues = [
	{ id: 'u-herb', name: 'Herb Powell' },
	{ id: 'u-lisa', name: 'Lisa Simpson' },
	{ id: 'u-ned', name: 'Ned Flanders' }
];

describe('appointment delegation rule (#2712)', () => {
	it('defaults to the whole centre without exceptions', () => {
		const rule = ruleForCentre({}, 'centre-nord');
		expect(rule).toEqual({
			mode: 'agency',
			excludedIds: [],
			selectedIds: []
		});
		expect(delegatesFor(rule, colleagues).map((c) => c.id)).toEqual([
			'u-herb',
			'u-lisa',
			'u-ned'
		]);
	});

	it('takes an exception out of the whole centre and lets her back in', () => {
		const out = toggleException(
			DEFAULT_APPOINTMENT_DELEGATION_RULE,
			'u-lisa'
		);
		expect(delegatesFor(out, colleagues).map((c) => c.id)).toEqual([
			'u-herb',
			'u-ned'
		]);
		const back = toggleException(out, 'u-lisa');
		expect(back.excludedIds).toEqual([]);
	});

	it('only lets selected people manage in the selected mode', () => {
		let rule = withMode(DEFAULT_APPOINTMENT_DELEGATION_RULE, 'selected');
		expect(delegatesFor(rule, colleagues)).toEqual([]);
		rule = addSelected(rule, 'u-ned');
		rule = addSelected(rule, 'u-ned');
		rule = addSelected(rule, 'u-herb');
		expect(rule.selectedIds).toEqual(['u-ned', 'u-herb']);
		// Centre order, not pick order.
		expect(delegatesFor(rule, colleagues).map((c) => c.id)).toEqual([
			'u-herb',
			'u-ned'
		]);
		rule = removeSelected(rule, 'u-ned');
		expect(rule.selectedIds).toEqual(['u-herb']);
	});

	it('keeps both lists when the mode switches back and forth', () => {
		const rule = addSelected(
			toggleException(DEFAULT_APPOINTMENT_DELEGATION_RULE, 'u-ned'),
			'u-lisa'
		);
		const roundTrip = withMode(withMode(rule, 'selected'), 'agency');
		expect(roundTrip).toEqual({
			mode: 'agency',
			excludedIds: ['u-ned'],
			selectedIds: ['u-lisa']
		});
	});

	it('ignores people who left the centre', () => {
		const rule = addSelected(
			withMode(DEFAULT_APPOINTMENT_DELEGATION_RULE, 'selected'),
			'u-gone'
		);
		expect(delegatesFor(rule, colleagues)).toEqual([]);
	});
});

describe('appointment delegation copy (#2712)', () => {
	const KEYS = [
		'title',
		'description',
		'modeLegend',
		'mode.agency',
		'mode.selected',
		'mode.agencyHint',
		'mode.selectedHint',
		'exceptions.hint',
		'exceptions.search',
		'exceptions.noMatches',
		'exceptions.summary',
		'selected.legend',
		'selected.picker',
		'selected.empty',
		'selected.remove',
		'severalCentres',
		'noColleagues',
		'note',
		'loading',
		'loadError',
		'saveError',
		'retry',
		'saving',
		'saved'
	];
	const at = (tree: any, path: string) =>
		path
			.split('.')
			.reduce(
				(node, key) => node?.[key],
				tree?.profile?.appointmentDelegation
			);

	it.each(Object.entries({ de, en, fr, ru, ti, tr }))(
		'has every key in %s',
		(_lang, tree) => {
			for (const key of KEYS) {
				expect(typeof at(tree, key), key).toBe('string');
			}
		}
	);

	it('uses Sie in de and the product owner’s du copy in de@informal', () => {
		expect(at(de, 'title')).toBe('Termine verwalten lassen');
		expect(at(de, 'description')).toMatch(/Ihre Termine/);
		// "Sie können …" would read as "you" in formal German.
		expect(at(de, 'note')).toMatch(/^Berechtigte können/);
		expect(at(deInformal, 'description')).toBe(
			'Wer darf deine Termine absagen oder neu vorschlagen, wenn du ausfällst?'
		);
		expect(at(deInformal, 'note')).toBe(
			'Berechtigte können künftige Termine absagen oder einen neuen Termin vorschlagen. Den Inhalt deiner Fälle sehen sie dadurch nicht.'
		);
	});
});
