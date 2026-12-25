// @vitest-environment oriso-jsdom
import * as React from 'react';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { SelectionSearchLayer } from './SelectionSearchLayer';
import { SEARCH_KEEP_OPEN_ATTRIBUTE } from './SessionsListToolbar';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));

const REFINE = 'sessionList.toolbar.search.selection.refine';
const NEW_SEARCH = 'sessionList.toolbar.search.selection.newSearch';

let finePointer = true;

beforeEach(() => {
	finePointer = true;
	vi.stubGlobal(
		'matchMedia',
		vi.fn((query: string) => ({
			matches: query === '(pointer: fine)' ? finePointer : false,
			media: query,
			addEventListener: () => undefined,
			removeEventListener: () => undefined
		}))
	);
	// jsdom has no layout: every range sits at the same place.
	Range.prototype.getBoundingClientRect = () =>
		({
			top: 40,
			bottom: 60,
			left: 100,
			right: 200,
			width: 100,
			height: 20
		}) as DOMRect;
});

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	window.getSelection()?.removeAllRanges();
});

const Card = ({ id, counsellor }: { id: number; counsellor: string }) => (
	<div data-cy="session-list-item" data-testid={`card-${id}`}>
		<div className="sessionsListItem__username">{`carlotta-${id}`}</div>
		<div data-cy="case-handover-who-is-who">
			<div className="sessionsListItem__whoIsWhoLine" data-role="asker">
				Ratsuchende:r
			</div>
			<div
				className="sessionsListItem__whoIsWhoLine"
				data-role="counsellor"
				data-testid={`counsellor-${id}`}
			>
				{`Berater:in: ${counsellor}`}
			</div>
		</div>
		<p className="sessionsListItem__subject" data-testid={`preview-${id}`}>
			Geheime Nachricht
		</p>
		<button type="button" data-testid={`select-${id}`}>
			Auswählen
		</button>
	</div>
);

const renderLayer = (
	extra: Partial<React.ComponentProps<typeof SelectionSearchLayer>> = {}
) => {
	const onRefine = vi.fn();
	const onNewSearch = vi.fn();
	const onCardClick = vi.fn();
	const onSelectClick = vi.fn();
	const view = render(
		<SelectionSearchLayer
			enabled
			roleLabels={['Berater:in', 'Ratsuchende:r']}
			onRefine={onRefine}
			onNewSearch={onNewSearch}
			{...extra}
		>
			<div onClick={onCardClick}>
				<Card id={1} counsellor="Marge Simpson" />
			</div>
			<div onClick={onSelectClick}>
				<Card id={2} counsellor="Homer Simpson" />
			</div>
		</SelectionSearchLayer>
	);
	return { onRefine, onNewSearch, onCardClick, onSelectClick, view };
};

/** Marks `text` inside `element` and releases the mouse there. */
const mark = async (element: HTMLElement, text?: string) => {
	const node = element.firstChild as Text;
	const content = node.textContent ?? '';
	const start = text ? content.indexOf(text) : 0;
	const range = document.createRange();
	range.setStart(node, start);
	range.setEnd(node, text ? start + text.length : content.length);
	const selection = window.getSelection()!;
	selection.removeAllRanges();
	selection.addRange(range);
	await act(async () => {
		fireEvent.mouseUp(element);
		await new Promise((resolve) => setTimeout(resolve, 0));
	});
};

const markAcross = async (from: HTMLElement, to: HTMLElement) => {
	const range = document.createRange();
	range.setStart(from.firstChild!, 0);
	range.setEnd(to.firstChild!, 3);
	window.getSelection()!.removeAllRanges();
	window.getSelection()!.addRange(range);
	await act(async () => {
		fireEvent.mouseUp(to);
		await new Promise((resolve) => setTimeout(resolve, 0));
	});
};

const bar = () => screen.queryByRole('toolbar');

describe('SelectionSearchLayer (FE#2718)', () => {
	it('marking the counsellor name opens the bar with both actions', async () => {
		renderLayer();
		await mark(screen.getByTestId('counsellor-1'), 'Marge Simpson');
		expect(bar()).not.toBeNull();
		expect(screen.getByRole('button', { name: REFINE })).toBeTruthy();
		expect(screen.getByRole('button', { name: NEW_SEARCH })).toBeTruthy();
	});

	it('"Suche verfeinern" hands over the name without the role label', async () => {
		const { onRefine, onNewSearch } = renderLayer();
		await mark(screen.getByTestId('counsellor-1'));
		fireEvent.click(screen.getByRole('button', { name: REFINE }));
		expect(onRefine).toHaveBeenCalledWith('Marge Simpson');
		expect(onNewSearch).not.toHaveBeenCalled();
		expect(bar()).toBeNull();
		expect(window.getSelection()?.isCollapsed).toBe(true);
	});

	it('"Neue Suche mit diesem Begriff" starts a new search', async () => {
		const { onRefine, onNewSearch } = renderLayer();
		await mark(screen.getByText('carlotta-2'));
		fireEvent.click(screen.getByRole('button', { name: NEW_SEARCH }));
		expect(onNewSearch).toHaveBeenCalledWith('carlotta-2');
		expect(onRefine).not.toHaveBeenCalled();
	});

	it('Escape closes the bar', async () => {
		renderLayer();
		await mark(screen.getByTestId('counsellor-1'), 'Marge');
		expect(bar()).not.toBeNull();
		fireEvent.keyDown(document, { key: 'Escape' });
		expect(bar()).toBeNull();
	});

	it('Tab moves into the bar; arrows move between its actions', async () => {
		renderLayer();
		await mark(screen.getByTestId('counsellor-1'), 'Marge');
		fireEvent.keyDown(screen.getByTestId('card-1'), { key: 'Tab' });
		const refine = screen.getByRole('button', { name: REFINE });
		expect(document.activeElement).toBe(refine);
		fireEvent.keyDown(refine, { key: 'ArrowRight' });
		expect(document.activeElement).toBe(
			screen.getByRole('button', { name: NEW_SEARCH })
		);
	});

	it('marking text does not open the case behind it', async () => {
		const { onCardClick } = renderLayer();
		await mark(screen.getByTestId('counsellor-1'), 'Marge');
		fireEvent.click(screen.getByTestId('counsellor-1'));
		expect(onCardClick).not.toHaveBeenCalled();
	});

	it('ignores a partial selection of the neutral counsellor label', async () => {
		renderLayer();
		const line = screen.getByTestId('counsellor-1');
		line.dataset.roleOnly = 'true';
		line.textContent = 'Beratungsperson';
		await mark(line, 'Beratung');
		expect(bar()).toBeNull();
	});

	it('message text is never offered as a search (privacy)', async () => {
		renderLayer();
		await mark(screen.getByTestId('preview-1'));
		expect(bar()).toBeNull();
	});

	it('a marking across two cards opens nothing', async () => {
		renderLayer();
		await markAcross(
			screen.getByTestId('counsellor-1'),
			screen.getByTestId('counsellor-2')
		);
		expect(bar()).toBeNull();
	});

	it('nothing on a phone (no fine pointer)', async () => {
		finePointer = false;
		renderLayer();
		await mark(screen.getByTestId('counsellor-1'), 'Marge');
		expect(bar()).toBeNull();
	});

	it('nothing while switched off', async () => {
		renderLayer({ enabled: false });
		await mark(screen.getByTestId('counsellor-1'), 'Marge');
		expect(bar()).toBeNull();
	});
	it('double-clicking a name to mark it does not open the case (review of #2773)', async () => {
		const { onCardClick } = renderLayer();
		await userEvent.dblClick(screen.getByTestId('counsellor-1'));
		await act(async () => {
			await new Promise((resolve) => setTimeout(resolve, 350));
		});
		expect(onCardClick).not.toHaveBeenCalled();
	});

	it('single click on the name opens the case (CI #2773, reclaim flow)', async () => {
		const { onCardClick } = renderLayer();
		await userEvent.click(screen.getByTestId('counsellor-1'));
		// Held for the double-click interval, then let through.
		expect(onCardClick).not.toHaveBeenCalled();
		await act(async () => {
			await new Promise((resolve) => setTimeout(resolve, 350));
		});
		expect(onCardClick).toHaveBeenCalledTimes(1);
	});

	it('a click that ends a marking on the name does not open the case', async () => {
		const { onCardClick } = renderLayer();
		await mark(screen.getByTestId('counsellor-1'), 'Marge');
		fireEvent.click(screen.getByTestId('counsellor-1'));
		await act(async () => {
			await new Promise((resolve) => setTimeout(resolve, 350));
		});
		expect(onCardClick).not.toHaveBeenCalled();
	});

	it('a click outside the name still opens the case', async () => {
		const { onCardClick } = renderLayer();
		fireEvent.click(screen.getByTestId('preview-1'));
		expect(onCardClick).toHaveBeenCalledTimes(1);
	});

	it('a marking elsewhere does not swallow a button on another card (review of #2773)', async () => {
		const { onSelectClick } = renderLayer();
		await mark(screen.getByTestId('counsellor-1'), 'Marge');
		fireEvent.click(screen.getByTestId('select-2'));
		expect(onSelectClick).toHaveBeenCalledTimes(1);
		fireEvent.click(screen.getByTestId('preview-2'));
		expect(onSelectClick).toHaveBeenCalledTimes(2);
	});

	it('the bar keeps the search panel open (review of #2773)', async () => {
		renderLayer();
		await mark(screen.getByTestId('counsellor-1'), 'Marge');
		expect(bar()!.hasAttribute(SEARCH_KEEP_OPEN_ATTRIBUTE)).toBe(true);
	});

	it('switched off and on again, the old bar does not come back (review of #2773)', async () => {
		const props = {
			roleLabels: ['Berater:in', 'Ratsuchende:r'],
			onRefine: vi.fn(),
			onNewSearch: vi.fn()
		};
		const children = <Card id={1} counsellor="Marge Simpson" />;
		const view = render(
			<SelectionSearchLayer enabled {...props}>
				{children}
			</SelectionSearchLayer>
		);
		await mark(screen.getByTestId('counsellor-1'), 'Marge');
		expect(bar()).not.toBeNull();
		view.rerender(
			<SelectionSearchLayer enabled={false} {...props}>
				{children}
			</SelectionSearchLayer>
		);
		expect(bar()).toBeNull();
		view.rerender(
			<SelectionSearchLayer enabled {...props}>
				{children}
			</SelectionSearchLayer>
		);
		expect(bar()).toBeNull();
	});

	it('closes once the name leaves the list scroll area, not the window (review of #2773)', async () => {
		const props = {
			enabled: true,
			roleLabels: ['Berater:in', 'Ratsuchende:r'],
			onRefine: vi.fn(),
			onNewSearch: vi.fn()
		};
		render(
			<div data-testid="scroller" style={{ overflowY: 'auto' }}>
				<SelectionSearchLayer {...props}>
					<Card id={1} counsellor="Marge Simpson" />
				</SelectionSearchLayer>
			</div>
		);
		const scroller = screen.getByTestId('scroller');
		// The list shows 100–300 px; the marked name (40–60 px) is above it.
		scroller.getBoundingClientRect = () =>
			({ top: 100, bottom: 300, left: 0, right: 400 }) as DOMRect;
		await mark(screen.getByTestId('counsellor-1'), 'Marge');
		expect(bar()).not.toBeNull();
		act(() => {
			scroller.dispatchEvent(new Event('scroll'));
		});
		expect(bar()).toBeNull();
	});
});
