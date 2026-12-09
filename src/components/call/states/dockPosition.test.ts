// @vitest-environment oriso-jsdom
import { afterEach, describe, expect, it } from 'vite-plus/test';
import {
	clampDock,
	DOCK_MARGIN,
	moveDockBy,
	readDockPosition,
	snapDock,
	writeDockPosition
} from './dockPosition';

/*
 * #2908: the minimised call can be moved. It stays inside the screen, snaps to
 * the nearer side edge on release so it never sits in the middle of the text,
 * and keeps its place for the call (sessionStorage), not for the next call.
 */
const viewport = { width: 1280, height: 800 };
const dock = { width: 392, height: 64 };

describe('dock position', () => {
	afterEach(() => sessionStorage.clear());

	it('keeps the dock inside the screen', () => {
		expect(clampDock({ x: -50, y: 900 }, dock, viewport)).toEqual({
			x: DOCK_MARGIN,
			y: viewport.height - dock.height - DOCK_MARGIN
		});
	});

	it('snaps to the nearer side edge and keeps the height it was let go at', () => {
		expect(snapDock({ x: 300, y: 200 }, dock, viewport)).toEqual({
			x: DOCK_MARGIN,
			y: 200
		});
		expect(snapDock({ x: 700, y: 200 }, dock, viewport)).toEqual({
			x: viewport.width - dock.width - DOCK_MARGIN,
			y: 200
		});
	});

	it('only moves up and down where the dock spans the screen (phone)', () => {
		const phone = { width: 390, height: 844 };
		const wide = { width: 366, height: 64 };
		expect(snapDock({ x: 40, y: 300 }, wide, phone)).toEqual({
			x: DOCK_MARGIN,
			y: 300
		});
	});

	it('moves by a keyboard step and stays inside the screen', () => {
		expect(moveDockBy({ x: 100, y: 20 }, 0, -64, dock, viewport)).toEqual({
			x: 100,
			y: DOCK_MARGIN
		});
	});

	it('remembers a place per call and forgets nothing it cannot read', () => {
		writeDockPosition('call-1', { x: 12, y: 300 });
		expect(readDockPosition('call-1')).toEqual({ x: 12, y: 300 });
		expect(readDockPosition('call-2')).toBeNull();
		sessionStorage.setItem('oriso.callDock.position:call-3', 'nonsense');
		expect(readDockPosition('call-3')).toBeNull();
		expect(readDockPosition(undefined)).toBeNull();
	});
});
