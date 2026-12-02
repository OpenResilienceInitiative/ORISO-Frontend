// @vitest-environment oriso-jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import {
	bringTargetIntoView,
	followTargetPosition,
	waitForTarget
} from './targetReadiness';

afterEach(() => {
	document.body.innerHTML = '';
});

describe('waitForTarget', () => {
	it('resolves immediately when the target is already in the DOM', async () => {
		document.body.innerHTML =
			'<nav data-tour-target="sessions-archive-tab"></nav>';

		const found = await waitForTarget(
			'[data-tour-target="sessions-archive-tab"]',
			{ timeoutMs: 50 }
		);

		expect(found).toBe(true);
	});

	it('resolves when the target appears before the timeout', async () => {
		const pending = waitForTarget('[data-tour-target="late"]', {
			timeoutMs: 1000,
			pollMs: 5
		});
		setTimeout(() => {
			const el = document.createElement('div');
			el.setAttribute('data-tour-target', 'late');
			document.body.appendChild(el);
		}, 20);

		await expect(pending).resolves.toBe(true);
	});

	it('resolves false after the bounded timeout when the target never appears', async () => {
		const found = await waitForTarget('[data-tour-target="never"]', {
			timeoutMs: 40,
			pollMs: 5
		});

		expect(found).toBe(false);
	});
});

describe('waitForTarget malformed selectors', () => {
	it('resolves false instead of rejecting on an invalid selector', async () => {
		await expect(
			waitForTarget(':::not-a-selector', { timeoutMs: 40 })
		).resolves.toBe(false);
	});
});

describe('bringTargetIntoView', () => {
	const target = (rect: Partial<DOMRect>) => {
		const element = document.createElement('div');
		element.getBoundingClientRect = () =>
			({ top: 0, left: 0, bottom: 10, right: 10, ...rect }) as DOMRect;
		element.scrollIntoView = vi.fn();
		return element;
	};

	it('leaves a visible target alone', () => {
		const element = target({ top: 100, bottom: 200 });
		bringTargetIntoView(element);
		expect(element.scrollIntoView).not.toHaveBeenCalled();
	});

	it('scrolls a target below the fold into the middle of its pane', () => {
		const element = target({
			top: window.innerHeight + 50,
			bottom: window.innerHeight + 150
		});
		bringTargetIntoView(element);
		expect(element.scrollIntoView).toHaveBeenCalledWith({
			block: 'center',
			inline: 'nearest'
		});
	});

	it('shows a target taller than the screen from its top', () => {
		const element = target({ top: -300, bottom: window.innerHeight * 3 });
		bringTargetIntoView(element);
		expect(element.scrollIntoView).toHaveBeenCalledWith({
			block: 'start',
			inline: 'nearest'
		});
	});

	it('ignores a missing target', () => {
		expect(() => bringTargetIntoView(null)).not.toThrow();
	});

	/**
	 * FE#2545: on a 1440 px desktop the Zeitstrahl's chip row is wider than
	 * its 376 px scroller, so "Alle als gelesen markieren" sits inside the
	 * window but cut off by the row. The spotlight would light an invisible
	 * button; the row is scrolled first, at once, because the scroller
	 * animates (`scroll-behavior: smooth`) and the spotlight is measured
	 * right after.
	 */
	const scroller = (rect: Partial<DOMRect>, overflowX: string) => {
		const element = document.createElement('div');
		element.style.overflowX = overflowX;
		element.getBoundingClientRect = () =>
			({ top: 80, bottom: 150, ...rect }) as DOMRect;
		Object.defineProperty(element, 'scrollWidth', { value: 496 });
		Object.defineProperty(element, 'clientWidth', { value: 376 });
		// The sideways-row reveal runs after this one; jsdom has no scrollTo.
		element.scrollTo = vi.fn();
		document.body.appendChild(element);
		return element;
	};

	it('scrolls a chip row at once when it cuts the target off', () => {
		const row = scroller({ left: 97, right: 473 }, 'auto');
		const element = target({ top: 92, bottom: 140, left: 545, right: 593 });
		row.appendChild(element);
		bringTargetIntoView(element);
		expect(element.scrollIntoView).toHaveBeenCalledWith({
			block: 'nearest',
			inline: 'nearest',
			behavior: 'instant'
		});
	});

	it('leaves a target alone that its scrolling row shows in full', () => {
		const row = scroller({ left: 97, right: 473 }, 'auto');
		const element = target({ top: 92, bottom: 140, left: 377, right: 425 });
		row.appendChild(element);
		bringTargetIntoView(element);
		expect(element.scrollIntoView).not.toHaveBeenCalled();
	});

	it('does not scroll a container that only hides its overflow', () => {
		const row = scroller({ left: 97, right: 473 }, 'hidden');
		const element = target({ top: 92, bottom: 140, left: 545, right: 593 });
		row.appendChild(element);
		bringTargetIntoView(element);
		expect(element.scrollIntoView).not.toHaveBeenCalled();
	});
});

describe('bringTargetIntoView in a sideways row', () => {
	const rowWith = (chipRect: Partial<DOMRect>) => {
		const row = document.createElement('div');
		row.style.overflowX = 'auto';
		Object.defineProperty(row, 'scrollWidth', { value: 800 });
		Object.defineProperty(row, 'clientWidth', { value: 400 });
		row.getBoundingClientRect = () =>
			({ top: 80, bottom: 120, left: 100, right: 500 }) as DOMRect;
		row.scrollLeft = 20;
		row.scrollTo = vi.fn();
		const chip = document.createElement('a');
		chip.getBoundingClientRect = () =>
			({ top: 84, bottom: 116, ...chipRect }) as DOMRect;
		chip.scrollIntoView = vi.fn();
		row.appendChild(chip);
		document.body.appendChild(row);
		return { row, chip };
	};

	it('moves the row at once so a chip cut at its right edge shows whole', () => {
		const { row, chip } = rowWith({ left: 460, right: 560 });
		bringTargetIntoView(chip);
		expect(row.scrollTo).toHaveBeenCalledWith({
			left: 80,
			behavior: 'instant'
		});
	});

	it('moves the row back for a chip cut at its left edge', () => {
		const { row, chip } = rowWith({ left: 70, right: 170 });
		bringTargetIntoView(chip);
		expect(row.scrollTo).toHaveBeenCalledWith({
			left: -10,
			behavior: 'instant'
		});
	});

	it('leaves the row alone when the chip already shows whole', () => {
		const { row, chip } = rowWith({ left: 200, right: 300 });
		bringTargetIntoView(chip);
		expect(row.scrollTo).not.toHaveBeenCalled();
	});
});

describe('followTargetPosition', () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	const movable = () => {
		const pane = document.createElement('div');
		const target = document.createElement('a');
		let left = 300;
		target.getBoundingClientRect = () =>
			({ left, top: 80, width: 80, height: 30 }) as DOMRect;
		pane.appendChild(target);
		document.body.appendChild(pane);
		return { pane, target, moveTo: (x: number) => (left = x) };
	};

	it('reports a move when the pane around the target scrolls', () => {
		const { pane, target, moveTo } = movable();
		const onMove = vi.fn();
		const stop = followTargetPosition(target, onMove);
		moveTo(240);
		pane.dispatchEvent(new Event('scroll'));
		expect(onMove).toHaveBeenCalledTimes(1);
		stop();
	});

	it('ignores a scroll somewhere else on the page', () => {
		const { target, moveTo } = movable();
		const elsewhere = document.createElement('div');
		document.body.appendChild(elsewhere);
		const onMove = vi.fn();
		const stop = followTargetPosition(target, onMove);
		moveTo(240);
		elsewhere.dispatchEvent(new Event('scroll'));
		expect(onMove).not.toHaveBeenCalled();
		stop();
	});

	it('catches a layout shift without any scroll', () => {
		vi.useFakeTimers();
		const { target, moveTo } = movable();
		const onMove = vi.fn();
		const stop = followTargetPosition(target, onMove);
		vi.advanceTimersByTime(300);
		expect(onMove).not.toHaveBeenCalled();
		moveTo(250);
		vi.advanceTimersByTime(300);
		expect(onMove).toHaveBeenCalledTimes(1);
		stop();
		moveTo(200);
		vi.advanceTimersByTime(600);
		expect(onMove).toHaveBeenCalledTimes(1);
	});
});
