import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { scrollToEnd } from './sessionHelpers';

const container = {
	scrollTop: 0,
	scrollHeight: 1000,
	scrollTo(_x: number, y: number) {
		this.scrollTop = Math.min(y, this.scrollHeight);
	}
};

describe('scrollToEnd', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		container.scrollTop = 0;
		container.scrollHeight = 1000;
		vi.stubGlobal('document', { querySelector: () => container });
		vi.stubGlobal('requestAnimationFrame', (run: () => void) =>
			setTimeout(run, 17)
		);
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it('keeps a later jump when an animation is still running (#3154)', () => {
		scrollToEnd(0, true);
		vi.advanceTimersByTime(120);
		container.scrollHeight = 4600;
		scrollToEnd(0, false);
		vi.advanceTimersByTime(2000);

		expect(container.scrollTop).toBe(4600);
	});
});
