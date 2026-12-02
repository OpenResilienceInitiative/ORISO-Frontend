// @vitest-environment oriso-jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { followLayout } from './followLayout';

describe('followLayout', () => {
	afterEach(() => {
		vi.restoreAllMocks();
		document.body.replaceChildren();
	});

	const flushFrames = async (count: number) => {
		for (let index = 0; index < count; index += 1) {
			await new Promise((resolve) => requestAnimationFrame(resolve));
		}
	};

	it('follows an anchor that moves without resizing, scrolling or animating', async () => {
		// "Fall auswählen": the batch summary above the list goes away, the
		// chevron moves up, nothing fires an event (Frank, 2 Dec 2026).
		const anchor = document.createElement('button');
		document.body.append(anchor);
		let top = 300;
		vi.spyOn(anchor, 'getBoundingClientRect').mockImplementation(
			() => ({ left: 100, top, width: 40, height: 40 }) as DOMRect
		);
		const update = vi.fn();
		const stop = followLayout(update, [anchor]);

		await flushFrames(2);
		expect(update).not.toHaveBeenCalled();

		top = 240;
		await flushFrames(2);
		expect(update).toHaveBeenCalledTimes(1);

		stop();
		top = 200;
		await flushFrames(2);
		expect(update).toHaveBeenCalledTimes(1);
	});
});
