/**
 * FE#2718: text marked on a found handover card refines the search or starts
 * a new one. Refining ANDs the marked text onto the current search as one
 * more term, written "Carlotta + Marge Simpson" in the search field.
 */
import { describe, expect, it } from 'vite-plus/test';
import {
	markedSearchText,
	refineSearchQuery,
	searchTermsOf,
	serverSearchTerm
} from './selectionSearchQuery';

const ROLE_LABELS = ['Berater:in', 'Ratsuchende:r'];

describe('searchTermsOf', () => {
	it('reads one term from a plain query', () => {
		expect(searchTermsOf('Carlotta')).toEqual(['Carlotta']);
	});

	it('splits on " + " and trims every term', () => {
		expect(searchTermsOf(' Carlotta  +  Marge Simpson ')).toEqual([
			'Carlotta',
			'Marge Simpson'
		]);
	});

	it('drops empty terms, a blank query has none', () => {
		expect(searchTermsOf('Carlotta + ')).toEqual(['Carlotta']);
		expect(searchTermsOf('   ')).toEqual([]);
	});
});

describe('a literal "+" stays part of the search (review of #2773)', () => {
	it('an e-mail address or a phone number is one term', () => {
		expect(searchTermsOf('anna+test@mail.de')).toEqual([
			'anna+test@mail.de'
		]);
		expect(searchTermsOf('+49 170 1234567')).toEqual(['+49 170 1234567']);
		expect(searchTermsOf('C++')).toEqual(['C++']);
	});

	it('the server is asked for the whole address or number', () => {
		expect(serverSearchTerm('anna+test@mail.de')).toBe('anna+test@mail.de');
		expect(serverSearchTerm('+49 170 1234567')).toBe('+49 170 1234567');
	});

	it('only the separator the feature writes splits terms', () => {
		expect(searchTermsOf('anna+test@mail.de + Marge')).toEqual([
			'anna+test@mail.de',
			'Marge'
		]);
		expect(refineSearchQuery('+49 170', 'Marge')).toBe('+49 170 + Marge');
	});
});

describe('serverSearchTerm', () => {
	it('asks the server for the first term; the list narrows by the rest', () => {
		expect(serverSearchTerm('Carlotta + Marge Simpson')).toBe('Carlotta');
		expect(serverSearchTerm('  Carlotta ')).toBe('Carlotta');
		expect(serverSearchTerm(' + ')).toBe('');
	});
});

describe('refineSearchQuery', () => {
	it('adds the marked text as one more term', () => {
		expect(refineSearchQuery('Carlotta', 'Marge Simpson')).toBe(
			'Carlotta + Marge Simpson'
		);
	});

	it('a blank search becomes the marked text', () => {
		expect(refineSearchQuery('  ', 'Marge Simpson')).toBe('Marge Simpson');
	});

	it('does not add a term the search already has', () => {
		expect(
			refineSearchQuery('Carlotta + Marge Simpson', 'marge simpson')
		).toBe('Carlotta + Marge Simpson');
	});
});

describe('markedSearchText', () => {
	it('collapses white space', () => {
		expect(markedSearchText('  Marge \n  Simpson ', ROLE_LABELS)).toBe(
			'Marge Simpson'
		);
	});

	it('leaves the role label out: the name is what the search finds', () => {
		expect(markedSearchText('Berater:in: Marge Simpson', ROLE_LABELS)).toBe(
			'Marge Simpson'
		);
		expect(markedSearchText('in: Marge Simpson', ROLE_LABELS)).toBe(
			'Marge Simpson'
		);
	});

	it('a role label alone or a single character is nothing to search', () => {
		expect(markedSearchText('Berater:in', ROLE_LABELS)).toBeNull();
		expect(markedSearchText('Ratsuchende:r', ROLE_LABELS)).toBeNull();
		expect(markedSearchText('M', ROLE_LABELS)).toBeNull();
	});

	it('a " + " in the marking does not split it into terms', () => {
		expect(markedSearchText('Marge + Homer', ROLE_LABELS)).toBe(
			'Marge Homer'
		);
	});

	it('a literal "+" in the marking stays', () => {
		expect(markedSearchText('anna+test@mail.de', ROLE_LABELS)).toBe(
			'anna+test@mail.de'
		);
	});
});
