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

it('clears active markers and timers and stops listening on cleanup', () => {
	vi.useFakeTimers();
	const remove = installScrollActivity(document);
	const area = document.createElement('div');
	document.body.append(area);
	try {
		area.dispatchEvent(new Event('scroll'));
		expect(area.hasAttribute('data-oriso-scrolling')).toBe(true);
		remove();
		expect(vi.getTimerCount()).toBe(0);
		expect(area.hasAttribute('data-oriso-scrolling')).toBe(false);
		area.dispatchEvent(new Event('scroll'));
		expect(area.hasAttribute('data-oriso-scrolling')).toBe(false);
	} finally {
		remove();
		area.remove();
	}
});

it('marks the viewport when the document scrolls', () => {
	vi.useFakeTimers();
	const remove = installScrollActivity(document);
	try {
		document.dispatchEvent(new Event('scroll'));
		expect(
			document.documentElement.hasAttribute('data-oriso-scrolling')
		).toBe(true);
		vi.advanceTimersByTime(800);
		expect(
			document.documentElement.hasAttribute('data-oriso-scrolling')
		).toBe(false);
	} finally {
		remove();
	}
});
