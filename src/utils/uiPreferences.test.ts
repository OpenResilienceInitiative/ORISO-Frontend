import { describe, expect, it, vi } from 'vite-plus/test';
import { apiPatchUserData } from '../api/apiPatchUserData';
import {
	favouriteCalendarView,
	readUiPreferences,
	saveUiPreference
} from './uiPreferences';

vi.mock('../api/apiPatchUserData', () => ({
	apiPatchUserData: vi.fn().mockResolvedValue(undefined)
}));

describe('favourite defaults (#2558 E)', () => {
	it('keeps only values this Frontend knows', () => {
		expect(
			readUiPreferences({
				calendarView: 'week',
				circleFormat: 'VIDEO',
				listFilter: 'liveChat'
			})
		).toEqual({
			calendarView: 'week',
			circleFormat: 'VIDEO',
			listFilter: 'liveChat'
		});
		expect(
			readUiPreferences({
				calendarView: 'year',
				circleFormat: 'ONSITE',
				listFilter: 'drafts'
			})
		).toEqual({ calendarView: null, circleFormat: null, listFilter: null });
		expect(readUiPreferences(undefined)).toEqual({
			calendarView: null,
			circleFormat: null,
			listFilter: null
		});
	});

	it('opens the calendar with the favourite, a week as three days on a phone', () => {
		expect(favouriteCalendarView({ calendarView: 'week' }, false)).toBe(
			'week'
		);
		expect(favouriteCalendarView({ calendarView: 'workWeek' }, true)).toBe(
			'threeDays'
		);
		expect(favouriteCalendarView({ calendarView: 'month' }, true)).toBe(
			'month'
		);
		expect(favouriteCalendarView({}, false)).toBeUndefined();
	});

	it('patches one field and clears with an empty string', async () => {
		await saveUiPreference('circleFormat', 'AUDIO');
		expect(apiPatchUserData).toHaveBeenLastCalledWith({
			uiPreferences: { circleFormat: 'AUDIO' }
		});
		await saveUiPreference('calendarView', null);
		expect(apiPatchUserData).toHaveBeenLastCalledWith({
			uiPreferences: { calendarView: '' }
		});
	});
});
