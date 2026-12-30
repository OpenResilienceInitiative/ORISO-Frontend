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
	cleanup,
	fireEvent,
	render,
	screen,
	within
} from '@testing-library/react';
import { ThreadPennants, type ThreadPennantItem } from './ThreadPennants';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, options?: Record<string, unknown>) =>
			options ? `${key} ${JSON.stringify(options)}` : key
	})
}));

const thread = (n: number, unread = false): ThreadPennantItem => ({
	number: n,
	unread,
	summary: {
		rootId: `root-${n}`,
		replyCount: n,
		lastReplyTs: n,
		rootPreview: `Root message ${n}`,
		lastReplyAuthor: '',
		lastReplyPreview: ''
	}
});

/** Every pennant and the "+n" are 100px wide; the row is `rowWidth`. */
const layOut = (rowWidth: number) => {
	vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
		function (this: HTMLElement) {
			const width = this.classList.contains('roomThreadPennants')
				? rowWidth
				: 100;
			return {
				width,
				height: 30,
				top: 0,
				left: 0,
				right: width,
				bottom: 30,
				x: 0,
				y: 0,
				toJSON: () => ({})
			} as DOMRect;
		}
	);
};

/**
 * Full pennants and "+n" are 100px, the compact copy measures 40px each;
 * the row is `rowWidth`.
 */
const layOutWithCompact = (rowWidth: number) => {
	vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
		function (this: HTMLElement) {
			const width = this.classList.contains('roomThreadPennants')
				? rowWidth
				: this.closest('.roomThreadPennants__measure--compact')
					? 40
					: 100;
			return {
				width,
				height: 30,
				top: 0,
				left: 0,
				right: width,
				bottom: 30,
				x: 0,
				y: 0,
				toJSON: () => ({})
			} as DOMRect;
		}
	);
};

beforeEach(() => {
	vi.stubGlobal(
		'ResizeObserver',
		class {
			observe() {}
			disconnect() {}
		}
	);
});

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

const pennantFor = (rootId: string) =>
	document.querySelector(
		`.roomThreadPennants > [data-thread-root="${rootId}"]`
	) as HTMLButtonElement | null;

describe('ThreadPennants', () => {
	it('shows compact pennants when the open one and "+n" would overflow the row', () => {
		// Full: the open pennant (100) + gap + "+n" (100) needs 208px > 150.
		// Compact: three 40px pennants and two gaps (136px) fit without a menu.
		layOutWithCompact(150);
		render(
			<ThreadPennants
				threads={[thread(1), thread(2), thread(3)]}
				activeRootId="root-3"
				onOpen={vi.fn()}
			/>
		);
		const row = document.querySelector('.roomThreadPennants');
		expect(row?.classList.contains('roomThreadPennants--compact')).toBe(
			true
		);
		expect(pennantFor('root-3')?.getAttribute('aria-pressed')).toBe('true');
		expect(pennantFor('root-1')).not.toBeNull();
		expect(
			document.querySelector('[data-cy="session-header-thread-more"]')
		).toBeNull();
	});

	it('keeps room for the open pennant and "+n" beside long pennants', () => {
		// QA on Dev 11 Dec (#2848): beside the centre's name the row shrank
		// to 0px and the threads ran past the chat column. The row now asks
		// for the compact open pennant (40), the gap and compact "+n" (40).
		layOutWithCompact(0);
		render(
			<ThreadPennants
				threads={[thread(1), thread(2), thread(3)]}
				activeRootId="root-3"
				onOpen={vi.fn()}
			/>
		);
		const row = document.querySelector<HTMLElement>('.roomThreadPennants')!;
		const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
		expect(row.style.minInlineSize).toBe(`${40 + gap + 40}px`);
	});

	it('keeps full pennants in a row that has room', () => {
		layOutWithCompact(1000);
		render(
			<ThreadPennants
				threads={[thread(1), thread(2)]}
				activeRootId="root-2"
				onOpen={vi.fn()}
			/>
		);
		expect(
			document
				.querySelector('.roomThreadPennants')
				?.classList.contains('roomThreadPennants--compact')
		).toBe(false);
	});

	it('opens the thread whose pennant is pressed', () => {
		layOut(1000);
		const onOpen = vi.fn();
		render(
			<ThreadPennants
				threads={[thread(1), thread(2), thread(3)]}
				onOpen={onOpen}
			/>
		);
		fireEvent.click(pennantFor('root-2')!);
		expect(onOpen).toHaveBeenCalledWith('root-2', pennantFor('root-2'));
		expect(
			screen.queryByRole('button', { name: /thread\.more/ })
		).toBeNull();
	});

	it('marks the open thread as pressed', () => {
		layOut(1000);
		render(
			<ThreadPennants
				threads={[thread(1), thread(2)]}
				activeRootId="root-2"
				onOpen={vi.fn()}
			/>
		);
		expect(pennantFor('root-2')?.getAttribute('aria-pressed')).toBe('true');
		expect(pennantFor('root-1')?.getAttribute('aria-pressed')).toBe(
			'false'
		);
	});

	it('puts what does not fit into the menu and opens a thread from it', () => {
		// 100 + 8 + 100 + 8 + 100 (+n) = 316: two pennants and the menu.
		layOut(320);
		const onOpen = vi.fn();
		render(
			<ThreadPennants
				threads={[thread(1), thread(2), thread(3), thread(4, true)]}
				onOpen={onOpen}
			/>
		);
		expect(pennantFor('root-1')).not.toBeNull();
		expect(pennantFor('root-2')).not.toBeNull();
		expect(pennantFor('root-3')).toBeNull();

		const more = document.querySelector(
			'[data-cy="session-header-thread-more"]'
		) as HTMLButtonElement;
		// A hidden thread has news: the +n says so, not only its dot.
		expect(more.getAttribute('aria-label')).toContain(
			'message.thread.pennantUnread'
		);
		fireEvent.click(more);
		expect(more?.getAttribute('aria-expanded')).toBe('true');
		const menu = screen.getByRole('menu');
		const entries = within(menu).getAllByRole('menuitem');
		expect(entries.map((entry) => entry.textContent)).toEqual([
			expect.stringContaining('Root message 3'),
			expect.stringContaining('Root message 4')
		]);
		fireEvent.click(entries[1]);
		expect(onOpen).toHaveBeenCalledWith('root-4', more);
		expect(screen.queryByRole('menu')).toBeNull();
	});

	it('keeps the open thread in the row even when it came last', () => {
		layOut(320);
		render(
			<ThreadPennants
				threads={[thread(1), thread(2), thread(3), thread(4)]}
				activeRootId="root-4"
				onOpen={vi.fn()}
			/>
		);
		expect(pennantFor('root-4')?.getAttribute('aria-pressed')).toBe('true');
		expect(pennantFor('root-2')).toBeNull();
	});

	it('moves focus into the menu, through it by arrow keys, and back on Escape', () => {
		layOut(320);
		render(
			<ThreadPennants
				threads={[thread(1), thread(2), thread(3), thread(4)]}
				onOpen={vi.fn()}
			/>
		);
		const more = document.querySelector(
			'[data-cy="session-header-thread-more"]'
		) as HTMLButtonElement;
		fireEvent.click(more);
		const entries = within(screen.getByRole('menu')).getAllByRole(
			'menuitem'
		);
		expect(more.getAttribute('aria-controls')).toBe(
			screen.getByRole('menu').id
		);
		expect(document.activeElement).toBe(entries[0]);
		fireEvent.keyDown(entries[0], { key: 'ArrowDown' });
		expect(document.activeElement).toBe(entries[1]);
		fireEvent.keyDown(entries[1], { key: 'ArrowDown' });
		expect(document.activeElement).toBe(entries[0]);
		fireEvent.keyDown(entries[0], { key: 'End' });
		expect(document.activeElement).toBe(entries[1]);
		fireEvent.keyDown(entries[1], { key: 'Escape' });
		expect(screen.queryByRole('menu')).toBeNull();
		expect(document.activeElement).toBe(more);
	});

	it('closes the menu on Tab and on a press outside', () => {
		layOut(320);
		render(
			<ThreadPennants
				threads={[thread(1), thread(2), thread(3), thread(4)]}
				onOpen={vi.fn()}
			/>
		);
		const more = document.querySelector(
			'[data-cy="session-header-thread-more"]'
		) as HTMLButtonElement;
		fireEvent.click(more);
		fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
		expect(screen.queryByRole('menu')).toBeNull();
		fireEvent.click(more);
		fireEvent.pointerDown(document.body);
		expect(screen.queryByRole('menu')).toBeNull();
	});

	it('never crashes when threads go away before the next measurement', () => {
		layOut(320);
		const { rerender } = render(
			<ThreadPennants
				threads={[thread(1), thread(2), thread(3), thread(4)]}
				activeRootId="root-4"
				onOpen={vi.fn()}
			/>
		);
		layOut(1000);
		expect(() =>
			rerender(
				<ThreadPennants
					threads={[thread(1), thread(2)]}
					onOpen={vi.fn()}
				/>
			)
		).not.toThrow();
		expect(pennantFor('root-1')).not.toBeNull();
		expect(pennantFor('root-2')).not.toBeNull();
		expect(pennantFor('root-4')).toBeNull();
	});

	it('names each pennant by its visible text first', () => {
		layOut(1000);
		render(<ThreadPennants threads={[thread(1, true)]} onOpen={vi.fn()} />);
		const name = pennantFor('root-1')!.getAttribute('aria-label')!;
		expect(name.startsWith('message.thread.pennantLabel')).toBe(true);
		expect(name).toContain('"preview":"Root message 1"');
		expect(name).toContain('message.thread.pennantUnread');
	});
});
