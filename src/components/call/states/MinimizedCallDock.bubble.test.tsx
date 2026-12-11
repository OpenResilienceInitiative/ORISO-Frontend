// @vitest-environment oriso-jsdom
/**
 * On a phone the minimised call is a round bubble (FE#2926, Frank 11 Dec,
 * variant A): the avatar with the running time, 64 × 64. A tap opens mute,
 * back to the call, move and hang-up above it; press and drag moves it to
 * the nearer side. A desktop keeps the pill with the name.
 */
import React from 'react';
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import englishCatalogue from '../../../resources/i18n/en/common.json';
import { MinimizedCallDock } from './MinimizedCallDock';
import { readDockPlacement, writeDockPlacement } from './dockPosition';

if (typeof window.PointerEvent === 'undefined')
	Object.defineProperty(window, 'PointerEvent', {
		configurable: true,
		value: class PointerEvent extends MouseEvent {
			pointerId: number;
			pointerType: string;
			constructor(type: string, init: PointerEventInit = {}) {
				super(type, init);
				this.pointerId = init.pointerId ?? 1;
				this.pointerType = init.pointerType ?? 'touch';
			}
		}
	});

const i18n = createInstance();
beforeAll(async () => {
	await i18n.use(initReactI18next).init({
		lng: 'en',
		resources: { en: { common: englishCatalogue } },
		defaultNS: 'common'
	});
});

const PHONE = { width: 390, height: 844 };
const BUBBLE = 64;
// Resting place from the stylesheet: right 12, 76 px above the bottom.
const REST = { x: PHONE.width - 12 - BUBBLE, y: PHONE.height - 76 - BUBBLE };

const setViewport = (width: number, height: number) => {
	Object.defineProperty(window, 'innerWidth', {
		configurable: true,
		value: width
	});
	Object.defineProperty(window, 'innerHeight', {
		configurable: true,
		value: height
	});
};

beforeEach(() => {
	window.sessionStorage.clear();
	setViewport(PHONE.width, PHONE.height);
	vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
		function (this: HTMLElement) {
			if (!this.classList.contains('minimized-call-dock'))
				return new DOMRect(0, 0, 0, 0);
			// jsdom lays nothing out: the place comes from the style.
			if (this.getAttribute('data-placed') === 'true') {
				const inset = Number.parseFloat(
					this.style.getPropertyValue('--dock-inset')
				);
				const y = Number.parseFloat(
					this.style.getPropertyValue('--dock-y')
				);
				const x =
					this.getAttribute('data-edge') === 'right'
						? window.innerWidth - BUBBLE - inset
						: inset;
				return new DOMRect(x, y, BUBBLE, BUBBLE);
			}
			return new DOMRect(
				window.innerWidth - 12 - BUBBLE,
				window.innerHeight - 76 - BUBBLE,
				BUBBLE,
				BUBBLE
			);
		}
	);
});
afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	vi.useRealTimers();
});

const handlers = () => ({
	onToggleMute: vi.fn(),
	onHangUp: vi.fn(),
	onExpand: vi.fn()
});

const renderDock = (
	props: Partial<React.ComponentProps<typeof MinimizedCallDock>> = {}
) => {
	const on = handlers();
	render(
		<I18nextProvider i18n={i18n}>
			<MinimizedCallDock
				party={{ name: 'ruhiger Fuchs 432' }}
				elapsedSeconds={724}
				isMuted={false}
				positionKey="call-1"
				{...on}
				{...props}
			/>
		</I18nextProvider>
	);
	return on;
};

const bubble = () =>
	screen.getByRole('button', { name: /^Call with ruhiger Fuchs 432, 12:04/ });
const controls = () => screen.queryByRole('group', { name: 'Call controls' });
const dock = () =>
	screen.getByRole('region', { name: 'Call with ruhiger Fuchs 432' });
/** A tap: a press and release in place, then the click it makes. */
const tap = (target: HTMLElement) => {
	fireEvent.pointerDown(target, { clientX: 350, clientY: 730, buttons: 1 });
	fireEvent.pointerUp(target, { clientX: 350, clientY: 730 });
	fireEvent.click(target, { detail: 1 });
};

/** MUI's click-away listener arms itself a tick after it mounts. */
const settle = () =>
	act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

describe('the minimised call on a phone is a bubble (FE#2926)', () => {
	it('shows the avatar and the running time, and no controls until tapped', () => {
		renderDock();
		expect(bubble().getAttribute('aria-expanded')).toBe('false');
		expect(dock().classList.contains('minimized-call-dock--bubble')).toBe(
			true
		);
		expect(screen.getByText('12:04')).toBeTruthy();
		expect(controls()).toBeNull();
		expect(screen.queryByRole('button', { name: 'Mute' })).toBeNull();
		expect(screen.queryByRole('button', { name: 'End call' })).toBeNull();
	});

	it('opens mute, back to the call, move and hang-up on a tap, each a 44 px round button', () => {
		renderDock();
		tap(bubble());
		expect(bubble().getAttribute('aria-expanded')).toBe('true');
		const group = controls();
		expect(group).toBeTruthy();
		expect(bubble().getAttribute('aria-controls')).toBe(group?.id);
		const names = Array.from(group?.querySelectorAll('button') ?? []).map(
			(button) => button.getAttribute('aria-label')
		);
		expect(names).toEqual([
			'Mute',
			'Back to the full call',
			'Move',
			'End call'
		]);
		group?.querySelectorAll('button').forEach((button) => {
			expect(button.className).toContain('call-fab-button');
			expect(button.className).not.toContain('call-fab-button--large');
		});
		expect(
			screen.getByRole('button', { name: 'End call' }).className
		).toContain('call-fab-button--hangup');
		expect(
			screen.getByRole('button', { name: 'Mute' }).className
		).toContain('call-fab-button--neutral');
	});

	it('closes on a second tap', () => {
		renderDock();
		tap(bubble());
		tap(bubble());
		expect(controls()).toBeNull();
		expect(bubble().getAttribute('aria-expanded')).toBe('false');
	});

	it('mutes and stays open; hangs up and goes back to the call, closing', async () => {
		const on = renderDock();
		tap(bubble());
		await userEvent.click(screen.getByRole('button', { name: 'Mute' }));
		expect(on.onToggleMute).toHaveBeenCalledTimes(1);
		expect(controls()).toBeTruthy();
		await userEvent.click(
			screen.getByRole('button', { name: 'Back to the full call' })
		);
		expect(on.onExpand).toHaveBeenCalledTimes(1);
		expect(controls()).toBeNull();
		tap(bubble());
		await userEvent.click(screen.getByRole('button', { name: 'End call' }));
		expect(on.onHangUp).toHaveBeenCalledTimes(1);
	});

	it('shows mute as pressed while muted', () => {
		renderDock({ isMuted: true });
		tap(bubble());
		expect(
			screen
				.getByRole('button', { name: 'Mute' })
				.getAttribute('aria-pressed')
		).toBe('true');
	});

	it('offers the camera in a video call', () => {
		renderDock({ isVideo: true, onToggleCamera: vi.fn() });
		tap(bubble());
		expect(
			screen.getByRole('button', { name: 'Turn off video' })
		).toBeTruthy();
	});

	it('closes by itself after 5 s without input after a tap', () => {
		vi.useFakeTimers();
		renderDock();
		tap(bubble());
		act(() => {
			vi.advanceTimersByTime(4900);
		});
		expect(controls()).toBeTruthy();
		act(() => {
			vi.advanceTimersByTime(200);
		});
		expect(controls()).toBeNull();
	});

	it('by keyboard: opens with focus on the first control, stays open, Escape closes back onto the bubble', async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		renderDock();
		bubble().focus();
		await userEvent.keyboard('{Enter}');
		expect(document.activeElement).toBe(
			screen.getByRole('button', { name: 'Mute' })
		);
		// Focus inside: no timer takes the controls away (WCAG 2.2.1).
		act(() => {
			vi.advanceTimersByTime(10_000);
		});
		expect(controls()).toBeTruthy();
		await userEvent.keyboard('{Escape}');
		expect(controls()).toBeNull();
		expect(document.activeElement).toBe(bubble());
	});

	it('moves by press and drag to the nearer side, and the release opens nothing', () => {
		renderDock();
		const from = { clientX: REST.x + 32, clientY: REST.y + 32 };
		fireEvent.pointerDown(bubble(), { ...from, buttons: 1 });
		fireEvent.pointerMove(bubble(), {
			clientX: from.clientX - 250,
			clientY: from.clientY - 300,
			buttons: 1
		});
		expect(dock().getAttribute('data-dragging')).toBe('true');
		fireEvent.pointerUp(bubble(), {
			clientX: from.clientX - 250,
			clientY: from.clientY - 300
		});
		fireEvent.click(bubble(), { detail: 1 });
		expect(controls()).toBeNull();
		expect(readDockPlacement('call-1')).toEqual({
			edge: 'left',
			inset: 12,
			y: REST.y - 300
		});
		expect(dock().getAttribute('data-edge')).toBe('left');
	});

	it('moves by keyboard from "Move": arrows move, Enter puts it down', async () => {
		renderDock();
		bubble().focus();
		await userEvent.keyboard('{Enter}');
		await userEvent.click(screen.getByRole('button', { name: 'Move' }));
		expect(controls()).toBeNull();
		expect(document.activeElement).toBe(bubble());
		expect(dock().getAttribute('data-dragging')).toBe('true');
		await userEvent.keyboard('{ArrowUp}{ArrowUp}{Enter}');
		expect(dock().getAttribute('data-dragging')).toBeNull();
		expect(controls()).toBeNull();
		expect(readDockPlacement('call-1')?.y).toBeLessThan(REST.y);
	});

	it('opens the controls below the bubble when it sits near the top', () => {
		writeDockPlacement('call-1', { edge: 'right', inset: 12, y: 40 });
		renderDock();
		tap(bubble());
		expect(dock().getAttribute('data-controls')).toBe('below');
	});

	it('keeps the pill with the name on a desktop', () => {
		setViewport(1024, 768);
		renderDock();
		expect(screen.getByRole('button', { name: 'Move call' })).toBeTruthy();
		expect(screen.getByRole('button', { name: 'Mute' })).toBeTruthy();
		expect(screen.getByText('ruhiger Fuchs 432')).toBeTruthy();
		expect(dock().classList.contains('minimized-call-dock--bubble')).toBe(
			false
		);
	});
	// ── From the review (FE#2926) ───────────────────────────────────────
	it('closes on a second tap on a touch screen, whose touchend comes before the click', async () => {
		renderDock();
		tap(bubble());
		await settle();
		const b = bubble();
		fireEvent.pointerDown(b, { clientX: 350, clientY: 730, buttons: 1 });
		fireEvent.touchStart(b);
		fireEvent.pointerUp(b, { clientX: 350, clientY: 730 });
		fireEvent.touchEnd(b);
		fireEvent.click(b, { detail: 1 });
		expect(controls()).toBeNull();
	});

	it('closes on a tap outside', async () => {
		renderDock();
		tap(bubble());
		await settle();
		fireEvent.click(document.body, { detail: 1 });
		expect(controls()).toBeNull();
	});

	it('puts the bubble down with a tap after "Move", for a phone without arrow keys', async () => {
		renderDock();
		tap(bubble());
		await userEvent.click(screen.getByRole('button', { name: 'Move' }));
		expect(dock().getAttribute('data-dragging')).toBe('true');
		tap(bubble());
		expect(dock().getAttribute('data-dragging')).toBeNull();
		expect(controls()).toBeNull();
	});

	it('puts the bubble down with a screen-reader activation in move mode', async () => {
		renderDock();
		tap(bubble());
		await userEvent.click(screen.getByRole('button', { name: 'Move' }));
		fireEvent.click(bubble(), { detail: 0 });
		expect(dock().getAttribute('data-dragging')).toBeNull();
	});

	it('still folds away 5 s after a control was tapped (it took focus)', async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		renderDock();
		tap(bubble());
		const mute = screen.getByRole('button', { name: 'Mute' });
		mute.focus();
		fireEvent.click(mute, { detail: 1 });
		act(() => {
			vi.advanceTimersByTime(5100);
		});
		expect(controls()).toBeNull();
	});

	it('lays the controls beside the bubble where neither above nor below has room', () => {
		setViewport(568, 320);
		renderDock();
		tap(bubble());
		expect(dock().getAttribute('data-controls')).toBe('start');
	});

	it('a drag ended by the browser (pointercancel) does not swallow the next keyboard activation', async () => {
		renderDock();
		const from = { clientX: REST.x + 32, clientY: REST.y + 32 };
		fireEvent.pointerDown(bubble(), { ...from, buttons: 1 });
		fireEvent.pointerMove(bubble(), {
			clientX: from.clientX - 100,
			clientY: from.clientY - 100,
			buttons: 1
		});
		fireEvent.pointerCancel(bubble(), from);
		bubble().focus();
		await userEvent.keyboard('{Enter}');
		expect(controls()).toBeTruthy();
	});

	it('closes from the bubble with Escape too', async () => {
		renderDock();
		tap(bubble());
		bubble().focus();
		await userEvent.keyboard('{Escape}');
		expect(controls()).toBeNull();
	});

	it('opens with Space', async () => {
		renderDock();
		bubble().focus();
		await userEvent.keyboard(' ');
		expect(controls()).toBeTruthy();
	});

	it('ends the move mode and keeps focus on the dock when the screen crosses the phone width', async () => {
		renderDock();
		tap(bubble());
		await userEvent.click(screen.getByRole('button', { name: 'Move' }));
		act(() => {
			setViewport(1024, 768);
			window.dispatchEvent(new Event('resize'));
		});
		expect(dock().getAttribute('data-dragging')).toBeNull();
		expect(document.activeElement).toBe(
			screen.getByRole('button', { name: 'Move call' })
		);
	});

	it('says "muted" in its name while muted', () => {
		renderDock({ isMuted: true });
		expect(
			screen.getByRole('button', {
				name: 'Call with ruhiger Fuchs 432, 12:04, muted'
			})
		).toBeTruthy();
	});
	it('folds the controls away when a drag starts, so they never ride off the screen', () => {
		renderDock();
		tap(bubble());
		expect(controls()).toBeTruthy();
		const from = { clientX: REST.x + 32, clientY: REST.y + 32 };
		fireEvent.pointerDown(bubble(), { ...from, buttons: 1 });
		fireEvent.pointerMove(bubble(), {
			clientX: from.clientX,
			clientY: 40,
			buttons: 1
		});
		expect(controls()).toBeNull();
		expect(bubble().getAttribute('aria-expanded')).toBe('false');
	});

	it('limits the row beside the bubble to the room left on a narrow screen', () => {
		// 320 × 480, video (5 controls), bubble on the left at y 148: the
		// row needs 268 px but only 216 px are left to its right.
		setViewport(320, 480);
		writeDockPlacement('call-1', { edge: 'left', inset: 12, y: 148 });
		renderDock({ isVideo: true, onToggleCamera: vi.fn() });
		tap(bubble());
		expect(dock().getAttribute('data-controls')).toBe('end');
		const group = controls() as HTMLElement;
		expect(group.style.getPropertyValue('--call-controls-room')).toBe(
			'216px'
		);
	});

	it('keeps focus on the dock when the screen crosses the phone width with the controls open', async () => {
		renderDock();
		bubble().focus();
		await userEvent.keyboard('{Enter}');
		expect(document.activeElement).toBe(
			screen.getByRole('button', { name: 'Mute' })
		);
		act(() => {
			setViewport(1024, 768);
			window.dispatchEvent(new Event('resize'));
		});
		expect(document.activeElement).toBe(
			screen.getByRole('button', { name: 'Move call' })
		);
	});

	it('keeps focus on the dock when the screen crosses back to a phone', () => {
		setViewport(1024, 768);
		renderDock();
		screen.getByRole('button', { name: 'Move call' }).focus();
		act(() => {
			setViewport(PHONE.width, PHONE.height);
			window.dispatchEvent(new Event('resize'));
		});
		expect(document.activeElement).toBe(bubble());
	});

	it('tells a screen reader the bubble is being moved', async () => {
		renderDock();
		tap(bubble());
		await userEvent.click(screen.getByRole('button', { name: 'Move' }));
		expect(bubble().getAttribute('aria-describedby')).toBeTruthy();
		const hint = document.getElementById(
			bubble().getAttribute('aria-describedby') as string
		);
		expect(hint?.textContent).toMatch(/arrow/i);
	});
});
