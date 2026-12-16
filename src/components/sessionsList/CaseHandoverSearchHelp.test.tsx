// @vitest-environment oriso-jsdom
import React from 'react';
import { cleanup, render } from '@testing-library/react';
import {
	enterPracticeMode,
	exitPracticeMode
} from '../../practice/practiceMode';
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

const STORAGE_KEY = 'oriso.caseHandover.searchHelpTip.herb-id';

/** Renders one visit and returns which view it showed. */
const visit = (userId = 'herb-id') => {
	const view = render(<CaseHandoverSearchHelp userId={userId} />);
	const help = view.container.querySelector<HTMLElement>(
		'[data-cy="case-handover-search-help"]'
	)!;
	const shown = {
		view: help.dataset.view,
		headline: help.querySelector('.emptyState__headline')?.textContent,
		text: help.querySelector('.caseHandoverSearchHelp__text')?.textContent,
		variant: help.querySelector<HTMLElement>('[data-cy="empty-state"]')
			?.dataset.emptyState
	};
	view.unmount();
	return shown;
};

const ids = CASE_HANDOVER_HELP_TIPS.map((tip) => tip.id);

let finePointer = true;

describe('case-handover search help — one view per visit (#2716)', () => {
	beforeEach(() => {
		window.localStorage.clear();
		finePointer = true;
		vi.stubGlobal(
			'matchMedia',
			vi.fn((query: string) => ({
				matches: query === '(pointer: fine)' ? finePointer : false,
				media: query,
				addEventListener: () => undefined,
				removeEventListener: () => undefined,
				addListener: () => undefined,
				removeListener: () => undefined
			}))
		);
	});
	afterEach(() => {
		cleanup();
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
	});

	it('shows the main view first, then one tip per visit, and starts the tips over after the last', () => {
		const shown = Array.from(
			{ length: ids.length + 2 },
			() => visit().view
		);
		expect(shown).toEqual(['main', ...ids, ids[0]]);
	});

	it('shows each view alone in the big circle: title and short text, no tip row', () => {
		const main = visit();
		expect(main).toEqual({
			view: 'main',
			headline: 'caseHandover.searchHelp.main.title',
			text: 'caseHandover.searchHelp.main.line1caseHandover.searchHelp.main.line2',
			variant: 'case-handover'
		});
		const tip = visit();
		expect(tip).toEqual({
			view: 'severalCases',
			headline: 'caseHandover.searchHelp.tips.severalCases.title',
			text: 'caseHandover.searchHelp.tips.severalCases.text',
			variant: 'case-handover-several-cases'
		});
		const view = render(<CaseHandoverSearchHelp userId="herb-id" />);
		expect(
			view.container.querySelectorAll('[data-cy="empty-state-animation"]')
		).toHaveLength(1);
		expect(view.container.textContent).not.toContain('proTip');
	});

	it('keeps the real visit history untouched during practice', () => {
		window.localStorage.setItem(STORAGE_KEY, '0');
		enterPracticeMode({ tourId: 'consultant-case-handover' });
		try {
			expect(visit().view).toBe('main');
			expect(window.localStorage.getItem(STORAGE_KEY)).toBe('0');
		} finally {
			exitPracticeMode();
		}
	});

	it('remembers the last view per person', () => {
		expect(visit('herb-id').view).toBe('main');
		expect(visit('herb-id').view).toBe(ids[0]);
		expect(visit('marge-id').view).toBe('main');
	});

	it('shows the main view on every visit when the browser keeps nothing', () => {
		vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
			throw new Error('blocked');
		});
		vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
			throw new Error('blocked');
		});
		expect(visit().view).toBe('main');
		expect(visit().view).toBe('main');
	});

	it('shows "mark a name" as the fourth tip (#2718)', () => {
		expect(ids).toEqual([
			'severalCases',
			'allOfPerson',
			'circleCount',
			'markName'
		]);
		window.localStorage.setItem(STORAGE_KEY, '2');
		expect(visit()).toEqual({
			view: 'markName',
			headline: 'caseHandover.searchHelp.tips.markName.title',
			text: 'caseHandover.searchHelp.tips.markName.text',
			variant: 'case-handover-mark-name'
		});
	});

	it('leaves "mark a name" out without a fine pointer, where the feature does nothing (review of #2773)', () => {
		finePointer = false;
		window.localStorage.setItem(STORAGE_KEY, '2');
		expect(visit().view).toBe('severalCases');
		const shown = Array.from({ length: 8 }, () => visit().view);
		expect(shown).not.toContain('markName');
	});

	it('shows the main view for a stored value it does not understand', () => {
		for (const stored of ['garbage', '', '  ', '0x1', '1e0']) {
			window.localStorage.setItem(STORAGE_KEY, stored);
			expect(visit().view).toBe('main');
		}
	});

	it('shows the main view for a stored index out of range', () => {
		for (const stored of ['-2', String(ids.length), '1.5']) {
			window.localStorage.setItem(STORAGE_KEY, stored);
			expect(visit().view).toBe('main');
		}
	});
});
