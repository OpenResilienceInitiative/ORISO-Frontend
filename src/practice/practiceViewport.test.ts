// @vitest-environment oriso-jsdom
import { createElement, type PropsWithChildren } from 'react';
import { renderHook } from '@testing-library/react';
import { Context as ResponsiveContext } from 'react-responsive';
import { describe, expect, it } from 'vite-plus/test';
import {
	canStartPracticeTourInViewport,
	useBeyondCompactCalendar
} from './practiceViewport';
import {
	PRACTICE_CALENDAR_TOUR_ID,
	PRACTICE_CASE_HANDOVER_TOUR_ID,
	PRACTICE_INTRO_TOUR_ID,
	PRACTICE_SUPERVISION_TOUR_ID
} from './practiceTourIds';

describe('useBeyondCompactCalendar', () => {
	it.each([
		{ width: 960, beyondCompact: false },
		{ width: 960.5, beyondCompact: true }
	])(
		'treats a $width px viewport as beyond compact: $beyondCompact',
		({ width, beyondCompact }) => {
			const { result, unmount } = renderHook(useBeyondCompactCalendar, {
				wrapper: ({ children }: PropsWithChildren) =>
					createElement(
						ResponsiveContext.Provider,
						{ value: { width } },
						children
					)
			});
			expect(result.current).toBe(beyondCompact);
			unmount();
		}
	);
});

describe('canStartPracticeTourInViewport', () => {
	it('needs fromL for every practice flow, and fromXL for supervision and case handover', () => {
		const narrow = { fromL: false, fromXL: false };
		const large = { fromL: true, fromXL: false };
		expect(
			canStartPracticeTourInViewport(PRACTICE_INTRO_TOUR_ID, narrow)
		).toBe(false);
		expect(
			canStartPracticeTourInViewport(PRACTICE_INTRO_TOUR_ID, large)
		).toBe(true);
		expect(
			canStartPracticeTourInViewport(
				PRACTICE_CASE_HANDOVER_TOUR_ID,
				large
			)
		).toBe(false);
		expect(
			canStartPracticeTourInViewport(PRACTICE_SUPERVISION_TOUR_ID, large)
		).toBe(false);
	});

	it('starts the Kalender flow only beyond the compact calendar, which has no "Als Nächstes"', () => {
		const large = { fromL: true, fromXL: false };
		expect(
			canStartPracticeTourInViewport(PRACTICE_CALENDAR_TOUR_ID, large)
		).toBe(false);
		expect(
			canStartPracticeTourInViewport(PRACTICE_CALENDAR_TOUR_ID, {
				...large,
				beyondCompactCalendar: false
			})
		).toBe(false);
		expect(
			canStartPracticeTourInViewport(PRACTICE_CALENDAR_TOUR_ID, {
				...large,
				beyondCompactCalendar: true
			})
		).toBe(true);
	});
});
