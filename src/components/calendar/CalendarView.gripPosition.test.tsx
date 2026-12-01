// @vitest-environment oriso-jsdom
/**
 * The working-time grips sit on the grid line of their time and a drag
 * reads the time off the time-slot rows, also when the day column is
 * taller than the rows (a large screen or the farthest-out zoom stretches
 * the column to the box). Before, both used the column height: on a
 * 1920×1200 window "Arbeitsende 17:00" sat below 21:00 and a one-hour
 * drag read 16:15.
 */
import * as React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { gripTop, measureColumn } from './CalendarView';
import { CalendarWorkGrip, portalZoom } from './CalendarWorkGrip';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, options?: Record<string, unknown>) =>
			options ? `${key} ${JSON.stringify(options)}` : key,
		i18n: { language: 'de' }
	})
}));

// jsdom has no PointerEvent; a MouseEvent carries clientY and button.
if (typeof window.PointerEvent === 'undefined')
	Object.defineProperty(window, 'PointerEvent', {
		configurable: true,
		value: class PointerEvent extends MouseEvent {
			pointerId = 1;
		}
	});

afterEach(() => {
	cleanup();
	document.body.innerHTML = '';
});

const FIRST = 7 * 60; // grid from 07:00 …
const LAST = 21 * 60; // … to 21:00
const SLOT_PX = 22; // half an hour, the default zoom
const GRID_TOP = 100;
const ROWS = (LAST - FIRST) / 30; // 28 rows, 616 px
const COLUMN_HEIGHT = 900; // the box is taller than the rows

const rectAt = (top: number, height: number, left = 0, width = 100) =>
	({
		top,
		bottom: top + height,
		left,
		right: left + width,
		width,
		height,
		x: left,
		y: top,
		toJSON: () => ({})
	}) as DOMRect;

const hhmm = (minutes: number) =>
	`${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}:00`;

/** A time grid whose rows end well above the bottom of the day column. */
const shortGrid = () => {
	const root = document.createElement('div');
	const slots = document.createElement('div');
	for (let i = 0; i < ROWS; i++) {
		const row = document.createElement('div');
		row.dataset.time = hhmm(FIRST + i * 30);
		row.getBoundingClientRect = () =>
			rectAt(GRID_TOP + i * SLOT_PX, SLOT_PX);
		slots.appendChild(row);
	}
	const column = document.createElement('div');
	column.setAttribute('role', 'cell');
	column.dataset.date = '2026-12-02';
	column.getBoundingClientRect = () =>
		rectAt(GRID_TOP, COLUMN_HEIGHT, 300, 150);
	root.append(slots, column);
	document.body.appendChild(root);
	return column;
};

/** Where the grid line of HH:mm lies on screen. */
const lineY = (minutes: number) =>
	GRID_TOP + ((minutes - FIRST) / 30) * SLOT_PX;

describe('working-time grips on a grid shorter than its column', () => {
	it('puts the 17:00 grip on the 17:00 line', () => {
		expect(gripTop('17:00', FIRST, LAST, SLOT_PX)).toBe(
			`${lineY(17 * 60) - GRID_TOP}px`
		);
		// And at the farthest-out zoom.
		expect(gripTop('17:00', FIRST, LAST, 18)).toBe(`${20 * 18}px`);
	});

	it('measures the drag against the time-slot rows, not the column', () => {
		const column = shortGrid();
		const grip = document.createElement('button');
		column.appendChild(grip);
		expect(measureColumn(FIRST, LAST)(grip)).toEqual({
			top: GRID_TOP,
			left: 300,
			width: 150,
			height: ROWS * SLOT_PX,
			firstMinute: FIRST,
			lastMinute: LAST
		});
	});

	it('reads 16:00 after a one-hour drag up from 17:00', () => {
		const column = shortGrid();
		const onChange = vi.fn();
		render(
			<CalendarWorkGrip
				edge="end"
				day={new Date(2026, 11, 2)}
				time="17:00"
				windows={[
					{ start: '09:00', end: '12:00' },
					{ start: '13:00', end: '17:00' }
				]}
				measure={measureColumn(FIRST, LAST)}
				onChange={onChange}
			/>,
			{ container: column }
		);
		const el = column.querySelector('.calendarGrip') as HTMLElement;
		const from = lineY(17 * 60);
		const to = lineY(16 * 60);
		fireEvent.pointerDown(el, { button: 0, clientY: from });
		fireEvent.pointerMove(el, { clientY: to });
		const ghost = document.querySelector<HTMLElement>(
			'[data-cy="calendar-grip-ghost"]'
		);
		expect(ghost?.textContent).toContain('"time":"16:00"');
		// The dashed line lies on the 16:00 line.
		expect(parseFloat(ghost?.style.top ?? '')).toBeCloseTo(to, 3);
		fireEvent.pointerUp(el, { clientY: to });
		expect(onChange).toHaveBeenCalledWith(
			expect.objectContaining({
				edge: 'end',
				from: '17:00',
				to: '16:00'
			}),
			expect.anything()
		);
	});
});

describe('portalZoom', () => {
	it('is 1 without CSS zoom and the zoom of the target with it', () => {
		expect(portalZoom()).toBe(1);
		const zoomed = document.createElement('div');
		Object.defineProperty(zoomed, 'currentCSSZoom', { value: 1.5 });
		expect(portalZoom(zoomed)).toBe(1.5);
	});
});
