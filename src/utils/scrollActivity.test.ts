// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vite-plus/test';
import { installScrollActivity } from './scrollActivity';

afterEach(() => {
	vi.useRealTimers();
});

it('tracks nested scroll areas independently from their latest scroll', () => {
	vi.useFakeTimers();
	const remove = installScrollActivity(document);
	const outer = document.createElement('div');
	const inner = document.createElement('div');
	outer.append(inner);
	document.body.append(outer);
	try {
		inner.dispatchEvent(new Event('scroll'));
		expect(inner.hasAttribute('data-oriso-scrolling')).toBe(true);
		expect(outer.hasAttribute('data-oriso-scrolling')).toBe(false);
		outer.dispatchEvent(new Event('scroll'));
		expect(outer.hasAttribute('data-oriso-scrolling')).toBe(true);
		vi.advanceTimersByTime(600);
		inner.dispatchEvent(new Event('scroll'));
		vi.advanceTimersByTime(200);
		expect(outer.hasAttribute('data-oriso-scrolling')).toBe(false);
		expect(inner.hasAttribute('data-oriso-scrolling')).toBe(true);
		vi.advanceTimersByTime(600);
		expect(inner.hasAttribute('data-oriso-scrolling')).toBe(false);
	} finally {
		remove();
		outer.remove();
	}
});
