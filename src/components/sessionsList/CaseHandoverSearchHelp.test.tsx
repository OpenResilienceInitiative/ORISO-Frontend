// @vitest-environment oriso-jsdom
import React from 'react';
import { cleanup, render } from '@testing-library/react';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import {
	CASE_HANDOVER_HELP_TIPS,
	CaseHandoverSearchHelp
} from './CaseHandoverSearchHelp';

vi.mock('lottie-react', () => ({ default: () => null }));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));

const shownTip = (userId = 'herb-id') => {
	const view = render(<CaseHandoverSearchHelp userId={userId} />);
	const tip = view.container.querySelector<HTMLElement>(
		'[data-cy="case-handover-search-help-tip"]'
	)!.dataset.tip;
	view.unmount();
	return tip;
};

const ids = CASE_HANDOVER_HELP_TIPS.map((tip) => tip.id);

describe('case-handover search help — pro tip per visit (#2716)', () => {
	beforeEach(() => window.localStorage.clear());
	afterEach(() => {
		cleanup();
		vi.restoreAllMocks();
	});

	it('shows the next tip on each visit and starts over after the last', () => {
		const shown = [...ids, ids[0]].map(() => shownTip());
		expect(shown).toEqual([...ids, ids[0]]);
	});

	it('remembers the last tip per person', () => {
		expect(shownTip('herb-id')).toBe(ids[0]);
		expect(shownTip('herb-id')).toBe(ids[1]);
		expect(shownTip('marge-id')).toBe(ids[0]);
	});

	it('shows the first tip when the browser keeps nothing', () => {
		vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
			throw new Error('blocked');
		});
		vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
			throw new Error('blocked');
		});
		expect(shownTip()).toBe(ids[0]);
		expect(shownTip()).toBe(ids[0]);
	});

	it('leaves out "mark a name" until #2718 is on dev', () => {
		expect(ids).toEqual(['severalCases', 'allOfPerson', 'circleCount']);
	});

	it('ignores a stored value it does not understand', () => {
		window.localStorage.setItem(
			'oriso.caseHandover.searchHelpTip.herb-id',
			'garbage'
		);
		expect(shownTip()).toBe(ids[0]);
	});

	it.each(['-2', '-1', String(ids.length), '99'])(
		'shows the first tip for an index out of range (%s)',
		(stored) => {
			window.localStorage.setItem(
				'oriso.caseHandover.searchHelpTip.herb-id',
				stored
			);
			expect(shownTip()).toBe(ids[0]);
		}
	);
});
