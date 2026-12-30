// @vitest-environment oriso-jsdom
import * as React from 'react';
import { useRef } from 'react';
import { act, cleanup, render } from '@testing-library/react';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { isStillAttached, useTimelineFollow } from './useTimelineFollow';

const ROW = 100;
const VIEW = 500;

interface Row {
	id: string;
	own?: boolean;
}

/**
 * jsdom has no layout: give the timeline a tiny scroll model — every
 * `.messageItem` is 100 px tall, the viewport 500 px, and `scrollTop` is
 * clamped like a browser does.
 */
const installScrollModel = (node: HTMLDivElement) => {
	let top = 0;
	const height = () => node.querySelectorAll('.messageItem').length * ROW;
	Object.defineProperty(node, 'clientHeight', {
		configurable: true,
		get: () => VIEW
	});
	Object.defineProperty(node, 'scrollHeight', {
		configurable: true,
		get: () => Math.max(VIEW, height())
	});
	Object.defineProperty(node, 'scrollTop', {
		configurable: true,
		get: () => top,
		set: (value: number) => {
			top = Math.max(0, Math.min(value, node.scrollHeight - VIEW));
		}
	});
};

let timeline: HTMLDivElement | null = null;

const Timeline = ({
	rows,
	tick = 0,
	trailer
}: {
	rows: Row[];
	tick?: number;
	trailer?: React.ReactNode;
}) => {
	const ref = useRef<HTMLDivElement | null>(null);
	useTimelineFollow(ref, 'room');
	return (
		<div
			data-tick={tick}
			ref={(node) => {
				if (node && node !== timeline) {
					installScrollModel(node);
					timeline = node;
				}
				ref.current = node;
			}}
		>
			{rows.map((row) => (
				<div
					key={row.id}
					data-message-id={row.id}
					className={`messageItem ${row.own ? 'messageItem--right' : ''}`}
				/>
			))}
			{trailer}
		</div>
	);
};

const rows = (count: number): Row[] =>
	Array.from({ length: count }, (_, i) => ({ id: `m${i}` }));

/** What a two-finger swipe or the scroll bar does: move, then `scroll`. */
const userScrollTo = (top: number) => {
	act(() => {
		timeline!.scrollTop = top;
		timeline!.dispatchEvent(new Event('scroll'));
	});
};

/** MutationObserver callbacks run as microtasks. */
const flushObservers = () => act(async () => {});

const bottom = () => timeline!.scrollHeight - VIEW;

beforeEach(() => {
	timeline = null;
	vi.useFakeTimers({
		toFake: [
			'setTimeout',
			'clearTimeout',
			'requestAnimationFrame',
			'cancelAnimationFrame'
		]
	});
});

afterEach(() => {
	cleanup();
	vi.useRealTimers();
});

describe('useTimelineFollow', () => {
	it('opens at the newest message', () => {
		render(<Timeline rows={rows(10)} />);
		expect(timeline!.scrollTop).toBe(500);
	});

	it('stays put while the reader is in the history and a message arrives', async () => {
		const { rerender } = render(<Timeline rows={rows(10)} />);
		userScrollTo(100);

		rerender(<Timeline rows={[...rows(10), { id: 'remote' }]} />);
		await flushObservers();

		expect(timeline!.scrollTop).toBe(100);
	});

	it('follows a new message while the reader rests at the bottom', async () => {
		const { rerender } = render(<Timeline rows={rows(10)} />);

		rerender(<Timeline rows={[...rows(10), { id: 'remote' }]} />);
		await flushObservers();

		expect(timeline!.scrollTop).toBe(bottom());
		expect(timeline!.scrollTop).toBe(600);
	});

	it('jumps to the reader’s own sent message even from the history', async () => {
		const { rerender } = render(<Timeline rows={rows(10)} />);
		userScrollTo(100);

		rerender(<Timeline rows={[...rows(10), { id: 'mine', own: true }]} />);
		await flushObservers();

		expect(timeline!.scrollTop).toBe(600);
	});

	it('a re-render without a new message never pulls the reader back', async () => {
		const { rerender } = render(<Timeline rows={rows(10)} />);
		// Inside the old 120 px "near bottom" window that snapped back.
		userScrollTo(420);

		rerender(<Timeline rows={rows(10)} tick={1} />);
		await flushObservers();
		act(() => {
			vi.runAllTimers();
		});

		expect(timeline!.scrollTop).toBe(420);
	});

	it('the delayed settle scroll does not undo a swipe that started right after opening', () => {
		render(<Timeline rows={rows(10)} />);
		userScrollTo(300);

		act(() => {
			vi.runAllTimers();
		});

		expect(timeline!.scrollTop).toBe(300);
	});

	it('even a small move up detaches: the next arrival leaves the reader there', async () => {
		const { rerender } = render(<Timeline rows={rows(10)} />);
		userScrollTo(490);

		rerender(<Timeline rows={[...rows(10), { id: 'remote' }]} />);
		await flushObservers();

		expect(timeline!.scrollTop).toBe(490);
	});

	it('scrolling back to the end re-attaches', async () => {
		const { rerender } = render(<Timeline rows={rows(10)} />);
		userScrollTo(100);
		userScrollTo(500);

		rerender(<Timeline rows={[...rows(10), { id: 'remote' }]} />);
		await flushObservers();

		expect(timeline!.scrollTop).toBe(600);
	});

	it('a message arriving while detached, then a deliberate scroll down to the end, re-attaches', async () => {
		const { rerender } = render(<Timeline rows={rows(10)} />);
		userScrollTo(480);
		rerender(<Timeline rows={[...rows(10), { id: 'remote-1' }]} />);
		await flushObservers();
		expect(timeline!.scrollTop).toBe(480);
		act(() => {
			vi.advanceTimersToNextFrame();
		});

		// Down by exactly as much as the timeline grew — a choice, not
		// the browser's scroll anchoring (CodeRabbit, PR #2847).
		userScrollTo(580);
		rerender(
			<Timeline
				rows={[...rows(10), { id: 'remote-1' }, { id: 'remote-2' }]}
			/>
		);
		await flushObservers();

		expect(timeline!.scrollTop).toBe(700);
	});
});

describe('useTimelineFollow — what counts as an arrival', () => {
	it('deleting the newest remote message does not pull a reader to their older own row', async () => {
		const base: Row[] = [
			...rows(9),
			{ id: 'mine', own: true },
			{ id: 'remote' }
		];
		const { rerender } = render(<Timeline rows={base} />);
		userScrollTo(100);

		rerender(<Timeline rows={base.slice(0, -1)} />);
		await flushObservers();

		expect(timeline!.scrollTop).toBe(100);
	});

	it('older history loading above (with own rows in it) is no arrival', async () => {
		const { rerender } = render(<Timeline rows={rows(10)} />);
		userScrollTo(0);

		rerender(
			<Timeline
				rows={[
					{ id: 'old-mine', own: true },
					{ id: 'old-remote' },
					...rows(10)
				]}
			/>
		);
		await flushObservers();

		expect(timeline!.scrollTop).toBe(0);
	});

	it('an own send is followed even when the oldest row goes away in the same batch', async () => {
		const { rerender } = render(<Timeline rows={rows(10)} />);
		userScrollTo(100);

		rerender(
			<Timeline
				rows={[
					...rows(10).slice(1),
					{ id: 'mine', own: true },
					{ id: 'remote' }
				]}
			/>
		);
		await flushObservers();

		expect(timeline!.scrollTop).toBe(timeline!.scrollHeight - VIEW);
	});

	it('an own send lands above a failed-send card at the end and is still followed', async () => {
		const failed = (
			<div
				className="messageItem messageItem--right"
				data-message-id="failed-1"
			/>
		);
		const { rerender } = render(
			<Timeline rows={rows(10)} trailer={failed} />
		);
		userScrollTo(100);

		rerender(
			<Timeline
				rows={[...rows(10), { id: 'mine', own: true }]}
				trailer={failed}
			/>
		);
		await flushObservers();

		expect(timeline!.scrollTop).toBe(timeline!.scrollHeight - VIEW);
	});
});

describe('useTimelineFollow — recovered history is no arrival', () => {
	it('an own message whose key arrives later does not pull a reader out of the history', async () => {
		const Recovering = ({ recovered }: { recovered: boolean }) => {
			const ref = useRef<HTMLDivElement | null>(null);
			useTimelineFollow(ref, 'room');
			return (
				<div
					ref={(node) => {
						if (node && node !== timeline) {
							installScrollModel(node);
							timeline = node;
						}
						ref.current = node;
					}}
				>
					{rows(10).map((row) => (
						<div
							key={row.id}
							data-message-id={row.id}
							className="messageItem"
						/>
					))}
					{recovered ? (
						<div
							key="row-old-mine"
							data-message-id="old-mine"
							className="messageItem messageItem--right"
						/>
					) : (
						<div
							key="missing-old-mine"
							className="missingKeyPlaceholder"
							data-message-ids="old-mine"
						/>
					)}
					<div data-message-id="latest" className="messageItem" />
				</div>
			);
		};
		const { rerender } = render(<Recovering recovered={false} />);
		userScrollTo(100);

		rerender(<Recovering recovered />);
		await flushObservers();

		expect(timeline!.scrollTop).toBe(100);
	});
});

describe('useTimelineFollow — a notice that takes in one more message', () => {
	it('a message folded into an existing missing-key notice is known once it recovers', async () => {
		const Folding = ({
			pendingIds,
			recovered
		}: {
			pendingIds: string;
			recovered: boolean;
		}) => {
			const ref = useRef<HTMLDivElement | null>(null);
			useTimelineFollow(ref, 'room');
			return (
				<div
					ref={(node) => {
						if (node && node !== timeline) {
							installScrollModel(node);
							timeline = node;
						}
						ref.current = node;
					}}
				>
					{rows(10).map((row) => (
						<div
							key={row.id}
							data-message-id={row.id}
							className="messageItem"
						/>
					))}
					<div
						key="missing-group"
						className="missingKeyPlaceholder"
						data-message-ids={pendingIds}
					/>
					{recovered && (
						<div
							key="row-old-mine"
							data-message-id="old-mine"
							className="messageItem messageItem--right"
						/>
					)}
				</div>
			);
		};
		const { rerender } = render(
			<Folding pendingIds="old-a" recovered={false} />
		);
		userScrollTo(100);

		// Only the notice's id list changes — no row is added or removed.
		rerender(<Folding pendingIds="old-a old-mine" recovered={false} />);
		await flushObservers();
		rerender(<Folding pendingIds="old-a" recovered />);
		await flushObservers();

		expect(timeline!.scrollTop).toBe(100);
	});
});

describe('useTimelineFollow — rows that leave are let go (code review, PR #2847)', () => {
	it('stops observing a removed row, so it is not held until the panel closes', async () => {
		const observedNow = new Set<Element>();
		const original = globalThis.ResizeObserver;
		globalThis.ResizeObserver = class {
			observe(target: Element) {
				observedNow.add(target);
			}
			unobserve(target: Element) {
				observedNow.delete(target);
			}
			disconnect() {
				observedNow.clear();
			}
		} as unknown as typeof ResizeObserver;
		try {
			const { rerender } = render(<Timeline rows={rows(3)} />);
			const leaving = timeline!.querySelector('[data-message-id="m0"]')!;
			expect(observedNow.has(leaving)).toBe(true);

			rerender(<Timeline rows={rows(3).slice(1)} />);
			await flushObservers();

			expect(observedNow.has(leaving)).toBe(false);
			expect(
				observedNow.has(
					timeline!.querySelector('[data-message-id="m1"]')!
				)
			).toBe(true);
		} finally {
			globalThis.ResizeObserver = original;
		}
	});
});

describe('isStillAttached', () => {
	const metrics = (scrollTop: number) => ({
		scrollTop,
		scrollHeight: 1000,
		clientHeight: 500
	});

	it('the true end is always attached', () => {
		expect(isStillAttached(metrics(500), 520, false)).toBe(true);
	});

	it('any move towards the history detaches', () => {
		expect(isStillAttached(metrics(495), 500, true)).toBe(false);
	});

	it('moving down into the bottom tolerance attaches', () => {
		expect(isStillAttached(metrics(480), 300, false)).toBe(true);
	});

	it('moving down but still far away stays detached', () => {
		expect(isStillAttached(metrics(200), 100, false)).toBe(false);
	});

	it('content growing above (scroll anchoring) does not re-attach a detached reader', () => {
		// 20 px above the end, then 100 px grew above: the browser moved
		// scrollTop by exactly those 100 px.
		expect(
			isStillAttached(
				{ scrollTop: 580, scrollHeight: 1100, clientHeight: 500 },
				480,
				false,
				1000
			)
		).toBe(false);
	});

	it('moving down while content grew is still a move towards the end', () => {
		expect(
			isStillAttached(
				{ scrollTop: 570, scrollHeight: 1100, clientHeight: 500 },
				480,
				false,
				1050
			)
		).toBe(true);
	});

	it('a scroll event without movement keeps the state', () => {
		expect(isStillAttached(metrics(300), 300, true)).toBe(true);
		expect(isStillAttached(metrics(300), 300, false)).toBe(false);
	});
});
