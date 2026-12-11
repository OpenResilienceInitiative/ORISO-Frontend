// @vitest-environment oriso-jsdom
import { afterEach, describe, expect, it } from 'vite-plus/test';
import {
	clampDock,
	DOCK_MARGIN,
	DOCK_STORAGE_KEY,
	dockAt,
	moveDockBy,
	placeDock,
	readDockPlacement,
	snapDock,
	untransformed,
	writeDockPlacement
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

	it('keeps a place by its nearer side edge, so a wider window keeps it there', () => {
		// Snapped to the right edge at 1280 px …
		const right = placeDock(
			{ x: viewport.width - dock.width - DOCK_MARGIN, y: 200 },
			dock,
			viewport
		);
		expect(right).toEqual({ edge: 'right', inset: DOCK_MARGIN, y: 200 });
		// … still at the right edge at 1920 px, not in the middle.
		expect(dockAt(right, dock, { width: 1920, height: 800 })).toEqual({
			x: 1920 - dock.width - DOCK_MARGIN,
			y: 200
		});
		// A place left of the middle counts from the left edge.
		expect(placeDock({ x: 100, y: 40 }, dock, viewport)).toEqual({
			edge: 'left',
			inset: 100,
			y: 40
		});
	});

	it('pulls a kept place back onto a smaller screen', () => {
		expect(
			dockAt({ edge: 'left', inset: 900, y: 2000 }, dock, viewport)
		).toEqual({
			x: viewport.width - dock.width - DOCK_MARGIN,
			y: viewport.height - dock.height - DOCK_MARGIN
		});
	});

	it('keeps one place, for the call it was made in, and reads nonsense as none', () => {
		writeDockPlacement('call-1', { edge: 'left', inset: 12, y: 300 });
		expect(readDockPlacement('call-1')).toEqual({
			edge: 'left',
			inset: 12,
			y: 300
		});
		expect(readDockPlacement('call-2')).toBeNull();
		// The next call's place replaces it: never one entry per call.
		writeDockPlacement('call-2', { edge: 'right', inset: 12, y: 40 });
		expect(readDockPlacement('call-1')).toBeNull();
		expect(sessionStorage.length).toBe(1);
		sessionStorage.setItem(DOCK_STORAGE_KEY, 'nonsense');
		expect(readDockPlacement('call-2')).toBeNull();
		sessionStorage.setItem(
			DOCK_STORAGE_KEY,
			JSON.stringify({ key: 'call-2', edge: 'up', inset: 1, y: 1 })
		);
		expect(readDockPlacement('call-2')).toBeNull();
		expect(readDockPlacement(undefined)).toBeNull();
	});

	it('measures where the dock is without its slide-in offset', () => {
		const rect = { left: 876, top: 736 };
		expect(untransformed(rect, 'matrix(1, 0, 0, 1, 0, 12)')).toEqual({
			x: 876,
			y: 724
		});
		// Some engines report a composited animation as a 3D matrix.
		expect(
			untransformed(
				rect,
				'matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 12, 0, 1)'
			)
		).toEqual({ x: 876, y: 724 });
		expect(untransformed(rect, 'none')).toEqual({ x: 876, y: 736 });
		expect(untransformed(rect, '')).toEqual({ x: 876, y: 736 });
	});
});
