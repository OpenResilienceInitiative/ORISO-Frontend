// @vitest-environment oriso-jsdom
import { act, renderHook, cleanup } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vite-plus/test';
import { useChatHistoryPagination } from './useChatHistoryPagination';

afterEach(cleanup);

it.each([false, true])(
	'preserves navigation during a delayed page when the scroll event has fired: %s',
	async (dispatchScroll) => {
		const container = document.createElement('div');
		container.style.setProperty('overflow-anchor', 'auto', 'important');
		let prependedHeight = 0;
		Object.defineProperties(container, {
			clientHeight: { value: 500 },
			scrollHeight: { get: () => 2000 + prependedHeight }
		});
		container.getBoundingClientRect = () => ({ top: 0 }) as DOMRect;
		(
			[
				['121', 0],
				['140', 1800]
			] as const
		).forEach(([id, offset]) => {
			const message = document.createElement('div');
			message.dataset.messageId = id;
			message.getBoundingClientRect = () => {
				const top = prependedHeight + offset - container.scrollTop;
				return { top, bottom: top + 80 } as DOMRect;
			};
			container.appendChild(message);
		});
		let resolve!: (hasMore: boolean) => void;
		const pending = new Promise<boolean>((done) => {
			resolve = done;
		});
		const load = vi.fn(() => pending);
		const timeline = { current: container };
		const { result, rerender } = renderHook(
			({ count }) => useChatHistoryPagination(timeline, 1, count, load),
			{ initialProps: { count: 20 } }
		);
		act(() => result.current());
		expect(container.style.getPropertyValue('overflow-anchor')).toBe(
			'none'
		);
		// Browser scroll geometry can change before its queued scroll event runs.
		container.scrollTop = 1500;
		if (dispatchScroll) container.dispatchEvent(new Event('scroll'));
		const newest = container.lastElementChild as HTMLElement;
		const chosenTop = newest.getBoundingClientRect().top;
		await act(async () => {
			prependedHeight = 2000;
			rerender({ count: 69 });
			resolve(true);
			await pending;
		});
		expect(newest.getBoundingClientRect().top).toBe(chosenTop);
		expect(load).toHaveBeenCalledTimes(1);
		expect(container.style.getPropertyValue('overflow-anchor')).toBe(
			'auto'
		);
		expect(container.style.getPropertyPriority('overflow-anchor')).toBe(
			'important'
		);
	}
);

it('keeps the reading position when the older page was asked for on an empty chat', async () => {
	const container = document.createElement('div');
	let height = 400;
	Object.defineProperties(container, {
		clientHeight: { value: 400 },
		scrollHeight: { get: () => height }
	});
	container.getBoundingClientRect = () => ({ top: 0 }) as DOMRect;
	const addRow = (id: string, offset: number, first = false) => {
		const message = document.createElement('div');
		message.dataset.messageId = id;
		message.dataset.offset = String(offset);
		message.getBoundingClientRect = () => {
			const top = Number(message.dataset.offset) - container.scrollTop;
			return { top, bottom: top + 80 } as DOMRect;
		};
		if (first) container.prepend(message);
		else container.append(message);
		return message;
	};
	let resolve!: (hasMore: boolean) => void;
	const page = new Promise<boolean>((done) => {
		resolve = done;
	});
	const load = vi.fn(() => page);
	const timeline = { current: container };
	const { rerender } = renderHook(
		({ count }) => useChatHistoryPagination(timeline, 1, count, load),
		{ initialProps: { count: 0 } }
	);
	await act(async () => {});
	expect(load).toHaveBeenCalledTimes(1);

	// The newest messages arrive, open and grow; the reader scrolls up.
	const oldest = addRow('$20', 0);
	const reading = addRow('$21', 1000);
	height = 2000;
	rerender({ count: 2 });
	container.scrollTop = 1600;
	container.dispatchEvent(new Event('scroll'));
	reading.dataset.offset = '1400';
	height = 2800;
	container.scrollTop = 1380;
	container.dispatchEvent(new Event('scroll'));
	const chosenTop = reading.getBoundingClientRect().top;

	await act(async () => {
		addRow('$1', 0, true);
		oldest.dataset.offset = '3000';
		reading.dataset.offset = '4400';
		height = 5800;
		rerender({ count: 3 });
		resolve(true);
		await page;
	});
	expect(reading.getBoundingClientRect().top).toBe(chosenTop);
});

it("does not restore an old page's anchoring over a new page after cancellation", async () => {
	const container = document.createElement('div');
	container.style.setProperty('overflow-anchor', 'auto');
	Object.defineProperties(container, {
		clientHeight: { value: 500 },
		scrollHeight: { value: 2000 }
	});
	const timeline = { current: container };
	let rejectFirst!: (error: Error) => void;
	const first = new Promise<boolean>((_, reject) => {
		rejectFirst = reject;
	});
	const firstLoad = () => first;
	const old = renderHook(() =>
		useChatHistoryPagination(timeline, 1, 20, firstLoad)
	);
	act(() => old.result.current());
	old.unmount();
	expect(container.style.getPropertyValue('overflow-anchor')).toBe('auto');
	let resolveSecond!: (hasMore: boolean) => void;
	const second = new Promise<boolean>((resolve) => {
		resolveSecond = resolve;
	});
	const secondLoad = () => second;
	const current = renderHook(() =>
		useChatHistoryPagination(timeline, 2, 20, secondLoad)
	);
	act(() => current.result.current());
	await act(async () => {
		rejectFirst(new Error('Old request failed'));
		await first.catch(() => undefined);
	});
	expect(container.style.getPropertyValue('overflow-anchor')).toBe('none');
	await act(async () => {
		resolveSecond(false);
		await second;
	});
	expect(container.style.getPropertyValue('overflow-anchor')).toBe('auto');
});

/**
 * Dev test 2 Dec 2026: a counsellor opened a handed-over case and saw 16 of
 * 17 messages until they scrolled to the very top. The sync window (20
 * events, some of them the handover's membership changes) ended just short
 * of the first message, and older history was only asked for at the top.
 */
const filledTimeline = () => {
	const container = document.createElement('div');
	Object.defineProperties(container, {
		clientHeight: { value: 500 },
		scrollHeight: { value: 2000 }
	});
	container.scrollTop = 1500;
	return { current: container };
};

it('loads one older page when a filled window holding room state opens', async () => {
	const load = vi.fn(() => Promise.resolve(true));
	const timeline = filledTimeline();
	const mayEndShort = vi.fn(() => true);
	const { rerender } = renderHook(
		({ count }) =>
			useChatHistoryPagination(timeline, 1, count, load, mayEndShort),
		{ initialProps: { count: undefined as number | undefined } }
	);
	await act(async () => {});
	expect(load).not.toHaveBeenCalled();
	await act(async () => {
		rerender({ count: 16 });
	});
	expect(load).toHaveBeenCalledTimes(1);
	// The opening page is one page: more history waits for the reader,
	// and a new message does not ask again.
	await act(async () => {
		rerender({ count: 17 });
	});
	expect(load).toHaveBeenCalledTimes(1);
	expect(mayEndShort).toHaveBeenCalledTimes(1);
	// Another conversation opens with its own page.
	const other = renderHook(() =>
		useChatHistoryPagination(timeline, 2, 5, load, mayEndShort)
	);
	await act(async () => {});
	expect(load).toHaveBeenCalledTimes(2);
	other.unmount();
});

it('leaves a filled window of plain messages for the reader to scroll (#1718)', async () => {
	const load = vi.fn(() => Promise.resolve(true));
	const timeline = filledTimeline();
	const { rerender } = renderHook(
		({ count }) =>
			useChatHistoryPagination(timeline, 1, count, load, () => false),
		{ initialProps: { count: undefined as number | undefined } }
	);
	await act(async () => {
		rerender({ count: 20 });
	});
	expect(load).not.toHaveBeenCalled();
	// Without a judgement from the caller the window is not asked about.
	renderHook(() => useChatHistoryPagination(timeline, 2, 20, load));
	await act(async () => {});
	expect(load).not.toHaveBeenCalled();
});
