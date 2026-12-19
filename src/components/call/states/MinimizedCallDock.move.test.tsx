// @vitest-environment oriso-jsdom
/**
 * The minimised call can be moved (#2908): by its grip with a pointer, and
 * by keyboard through "Move" in its menu or the grip itself. Where it was put
 * stays for the call (sessionStorage, keyed by the call).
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

// jsdom has no PointerEvent: a press would carry no position.
if (typeof window.PointerEvent === 'undefined')
	Object.defineProperty(window, 'PointerEvent', {
		configurable: true,
		value: class PointerEvent extends MouseEvent {
			pointerId: number;
			pointerType: string;
			constructor(type: string, init: PointerEventInit = {}) {
				super(type, init);
				this.pointerId = init.pointerId ?? 1;
				this.pointerType = init.pointerType ?? 'mouse';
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

const VIEWPORT = { width: 1024, height: 768 };
// Resting place from the stylesheet: right 24, bottom 12.
const REST = { x: 1024 - 24 - 392, y: 768 - 12 - 64 };

beforeEach(() => {
	window.sessionStorage.clear();
	Object.defineProperty(window, 'innerWidth', {
		configurable: true,
		value: VIEWPORT.width
	});
	Object.defineProperty(window, 'innerHeight', {
		configurable: true,
		value: VIEWPORT.height
	});
	// jsdom lays nothing out: the dock reports its place from its style.
	vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
		function (this: HTMLElement) {
			if (!this.classList.contains('minimized-call-dock'))
				return new DOMRect(0, 0, 0, 0);
			const place = placeOf(this);
			return new DOMRect(place?.x ?? REST.x, place?.y ?? REST.y, 392, 64);
		}
	);
});
afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

const renderDock = (positionKey?: string) =>
	render(
		<I18nextProvider i18n={i18n}>
			<MinimizedCallDock
				party={{ name: 'ruhiger Fuchs 432' }}
				elapsedSeconds={5}
				isMuted={false}
				onToggleMute={vi.fn()}
				onHangUp={vi.fn()}
				onExpand={vi.fn()}
				positionKey={positionKey}
			/>
		</I18nextProvider>
	);

const dock = () =>
	screen.getByRole('region', { name: 'Call with ruhiger Fuchs 432' });
const grip = () => screen.getByRole('button', { name: 'Move call' });
/** Where the placement in the dock's attributes puts it, or null at rest. */
function placeOf(element: HTMLElement) {
	if (element.getAttribute('data-placed') !== 'true') return null;
	const inset = Number.parseFloat(
		element.style.getPropertyValue('--dock-inset')
	);
	const y = Number.parseFloat(element.style.getPropertyValue('--dock-y'));
	const x =
		element.getAttribute('data-edge') === 'right'
			? window.innerWidth - 392 - inset
			: inset;
	return { x, y };
}

describe('moving the minimised call (#2908)', () => {
	it('has a grip, and rests where the stylesheet puts it', () => {
		renderDock('call-1');
		expect(grip()).toBeTruthy();
		expect(placeOf(dock())).toBeNull();
	});

	it('follows a pointer drag, snaps to the nearer side and keeps the place for the call', () => {
		renderDock('call-1');
		const from = { clientX: REST.x + 20, clientY: REST.y + 32 };
		fireEvent.pointerDown(grip(), { ...from, buttons: 1 });
		fireEvent.pointerMove(grip(), {
			clientX: from.clientX - 300,
			clientY: from.clientY - 400,
			buttons: 1
		});
		// While held: under the pointer, and marked as held.
		expect(placeOf(dock())).toEqual({ x: REST.x - 300, y: REST.y - 400 });
		expect(dock().getAttribute('data-dragging')).toBe('true');

		fireEvent.pointerUp(grip(), {
			clientX: from.clientX - 300,
			clientY: from.clientY - 400
		});
		// Its centre was left of the middle: to the left edge.
		expect(placeOf(dock())).toEqual({ x: 12, y: REST.y - 400 });
		expect(dock().getAttribute('data-dragging')).toBeNull();
		expect(readDockPlacement('call-1')).toEqual({
			edge: 'left',
			inset: 12,
			y: REST.y - 400
		});
	});

	it('ignores a press that never moves past the threshold', () => {
		renderDock('call-1');
		const from = { clientX: REST.x + 20, clientY: REST.y + 32 };
		fireEvent.pointerDown(grip(), { ...from, buttons: 1 });
		fireEvent.pointerMove(grip(), {
			clientX: from.clientX + 2,
			clientY: from.clientY + 2,
			buttons: 1
		});
		fireEvent.pointerUp(grip(), from);
		expect(placeOf(dock())).toBeNull();
		expect(readDockPlacement('call-1')).toBeNull();
	});

	it('comes back where it was put for the same call, not for another', () => {
		writeDockPlacement('call-1', { edge: 'left', inset: 12, y: 100 });
		const { unmount } = renderDock('call-1');
		expect(placeOf(dock())).toEqual({ x: 12, y: 100 });
		unmount();
		renderDock('call-2');
		expect(placeOf(dock())).toBeNull();
	});

	it('pulls a kept place back onto a smaller screen', () => {
		writeDockPlacement('call-1', { edge: 'left', inset: 900, y: 2000 });
		renderDock('call-1');
		expect(placeOf(dock())).toEqual({
			x: VIEWPORT.width - 392 - 12,
			// No lower than the resting dock: 12 + 12 above the bottom.
			y: VIEWPORT.height - 64 - 24
		});
	});

	it('stops a drag where the stylesheet stops the dock, above the phone navigation', () => {
		// A phone: the resting dock keeps 76 px above the bottom (the nav).
		Object.defineProperty(window, 'innerWidth', {
			configurable: true,
			value: 390
		});
		Object.defineProperty(window, 'innerHeight', {
			configurable: true,
			value: 844
		});
		renderDock('call-1');
		// A phone shows the bubble (FE#2926); it is its own handle.
		const handle = screen.getByRole('button', {
			name: /^Call with ruhiger Fuchs 432/
		});
		const from = { clientX: 30, clientY: 600 };
		fireEvent.pointerDown(handle, { ...from, buttons: 1 });
		fireEvent.pointerMove(handle, {
			clientX: 30,
			clientY: 2000,
			buttons: 1
		});
		fireEvent.pointerUp(handle, { clientX: 30, clientY: 2000 });
		// What JS keeps is where CSS draws it, so the next drag or arrow key
		// moves the dock at once instead of using up a hidden gap first.
		expect(readDockPlacement('call-1')?.y).toBe(844 - 64 - 76);
	});

	it('captures the pointer on press, so a fast drag off the grip still moves it', () => {
		renderDock('call-1');
		const capture = vi.fn();
		grip().setPointerCapture = capture;
		fireEvent.pointerDown(grip(), {
			clientX: REST.x + 20,
			clientY: REST.y + 32,
			buttons: 1,
			pointerId: 7
		});
		expect(capture).toHaveBeenCalledWith(7);
	});

	it('moves by keyboard from the menu: arrows move, Enter puts it down', async () => {
		const user = userEvent.setup();
		renderDock('call-1');
		await user.click(screen.getByRole('button', { name: 'More options' }));
		await user.click(
			await screen.findByRole('menuitem', { name: /^Move/ })
		);
		// Move mode: the grip has focus and says so.
		expect(document.activeElement).toBe(grip());
		expect(grip().getAttribute('aria-pressed')).toBe('true');
		expect(dock().getAttribute('data-dragging')).toBe('true');

		await user.keyboard('{ArrowUp}{ArrowUp}{Shift>}{ArrowLeft}{/Shift}');
		expect(placeOf(dock())).toEqual({ x: REST.x - 64, y: REST.y - 32 });

		await user.keyboard('{Enter}');
		expect(grip().getAttribute('aria-pressed')).toBe('false');
		expect(dock().getAttribute('data-dragging')).toBeNull();
		// Placed where the keys put it: no snap, the keyboard is exact.
		// Right of the middle: counted from the right edge (24 + 64 px).
		expect(readDockPlacement('call-1')).toEqual({
			edge: 'right',
			inset: 24 + 64,
			y: REST.y - 32
		});
	});

	it('puts it back with Escape, and does not keep the moves', async () => {
		const user = userEvent.setup();
		renderDock('call-1');
		grip().focus();
		await user.keyboard('{Enter}');
		expect(grip().getAttribute('aria-pressed')).toBe('true');
		await user.keyboard('{ArrowUp}{ArrowUp}');
		await user.keyboard('{Escape}');
		expect(grip().getAttribute('aria-pressed')).toBe('false');
		expect(placeOf(dock())).toBeNull();
		expect(readDockPlacement('call-1')).toBeNull();
	});

	it('announces the move mode for screen readers', async () => {
		const user = userEvent.setup();
		renderDock('call-1');
		grip().focus();
		await user.keyboard('{Enter}');
		expect(
			screen.getByText(/Arrow keys move the call/, {
				selector: '[aria-live] *, [aria-live]'
			})
		).toBeTruthy();
	});

	it('moves without a key, it only forgets the place afterwards', () => {
		renderDock(undefined);
		const from = { clientX: REST.x + 20, clientY: REST.y + 32 };
		fireEvent.pointerDown(grip(), { ...from, buttons: 1 });
		fireEvent.pointerMove(grip(), {
			clientX: from.clientX - 300,
			clientY: from.clientY,
			buttons: 1
		});
		fireEvent.pointerUp(grip(), {
			clientX: from.clientX - 300,
			clientY: from.clientY
		});
		expect(placeOf(dock())?.x).toBe(12);
		expect(window.sessionStorage.length).toBe(0);
	});

	it('stays in move mode after Space, which a button acts on at key-up', async () => {
		const user = userEvent.setup();
		renderDock('call-1');
		grip().focus();
		await user.keyboard(' ');
		expect(grip().getAttribute('aria-pressed')).toBe('true');
		await user.keyboard('{ArrowUp}');
		await user.keyboard(' ');
		expect(grip().getAttribute('aria-pressed')).toBe('false');
		expect(readDockPlacement('call-1')?.y).toBe(REST.y - 16);
	});

	it('keeps nothing when the move mode ends without a move', async () => {
		const user = userEvent.setup();
		renderDock('call-1');
		grip().focus();
		await user.keyboard('{Enter}');
		await user.keyboard('{Enter}');
		expect(grip().getAttribute('aria-pressed')).toBe('false');
		expect(placeOf(dock())).toBeNull();
		expect(readDockPlacement('call-1')).toBeNull();
	});

	it('stays at the right edge when the window gets wider', () => {
		renderDock('call-1');
		const from = { clientX: REST.x + 20, clientY: REST.y + 32 };
		fireEvent.pointerDown(grip(), { ...from, buttons: 1 });
		fireEvent.pointerMove(grip(), {
			clientX: from.clientX + 50,
			clientY: from.clientY - 200,
			buttons: 1
		});
		fireEvent.pointerUp(grip(), {
			clientX: from.clientX + 50,
			clientY: from.clientY - 200
		});
		expect(dock().getAttribute('data-edge')).toBe('right');
		act(() => {
			Object.defineProperty(window, 'innerWidth', {
				configurable: true,
				value: 1920
			});
			window.dispatchEvent(new Event('resize'));
		});
		expect(placeOf(dock())?.x).toBe(1920 - 392 - 12);
	});
});
