// @vitest-environment oriso-jsdom
/**
 * The minimised call can be moved (#2908): by its grip with a pointer, and
 * by keyboard through "Move" in its menu or the grip itself. Where it was put
 * stays for the call (sessionStorage, keyed by the call).
 */
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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
import { readDockPosition, writeDockPosition } from './dockPosition';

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
			const left = Number.parseFloat(this.style.left);
			const top = Number.parseFloat(this.style.top);
			return new DOMRect(
				Number.isFinite(left) ? left : REST.x,
				Number.isFinite(top) ? top : REST.y,
				392,
				64
			);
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
const placeOf = (element: HTMLElement) => ({
	x: Number.parseFloat(element.style.left),
	y: Number.parseFloat(element.style.top)
});

describe('moving the minimised call (#2908)', () => {
	it('has a grip, and rests where the stylesheet puts it', () => {
		renderDock('call-1');
		expect(grip()).toBeTruthy();
		expect(dock().style.left).toBe('');
		expect(dock().style.top).toBe('');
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
		expect(readDockPosition('call-1')).toEqual({ x: 12, y: REST.y - 400 });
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
		expect(dock().style.left).toBe('');
		expect(readDockPosition('call-1')).toBeNull();
	});

	it('comes back where it was put for the same call, not for another', () => {
		writeDockPosition('call-1', { x: 12, y: 100 });
		const { unmount } = renderDock('call-1');
		expect(placeOf(dock())).toEqual({ x: 12, y: 100 });
		unmount();
		renderDock('call-2');
		expect(dock().style.left).toBe('');
	});

	it('pulls a kept place back onto a smaller screen', () => {
		writeDockPosition('call-1', { x: 900, y: 2000 });
		renderDock('call-1');
		expect(placeOf(dock())).toEqual({
			x: VIEWPORT.width - 392 - 12,
			y: VIEWPORT.height - 64 - 12
		});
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
		expect(readDockPosition('call-1')).toEqual({
			x: REST.x - 64,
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
		expect(dock().style.left).toBe('');
		expect(readDockPosition('call-1')).toBeNull();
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
		expect(placeOf(dock()).x).toBe(12);
		expect(window.sessionStorage.length).toBe(0);
	});
});
