import type { CalendarViewName } from '../components/calendar/calendarViews';
import {
	COMPACT_VIEWS,
	DESKTOP_VIEWS
} from '../components/calendar/calendarViews';
import type { SessionToolbarChipFilter } from '../components/sessionsList/sessionToolbarFilters';

/**
 * ORISO-Frontend#2558 E: a counsellor's favourite defaults per area, stored
 * on the account (UserService `uiPreferences`, PATCH /users/data with merge
 * semantics: an omitted field stays, an empty string clears it). They follow
 * the counsellor to every browser.
 */
export type CircleFormat = 'TEXT' | 'AUDIO' | 'VIDEO';

export interface UiPreferences {
	calendarView?: CalendarViewName | null;
	circleFormat?: CircleFormat | null;
	listFilter?: SessionToolbarChipFilter | null;
}

export const CIRCLE_FORMATS: CircleFormat[] = ['TEXT', 'AUDIO', 'VIDEO'];

/** Chips a counsellor can open "Meine Gespräche" with. */
export const LIST_FILTERS: SessionToolbarChipFilter[] = [
	'unread',
	'nearby',
	'liveChat',
	'groups',
	'internalGroup',
	'supervision'
];

/** The preferences as the UserService sends them: any string, or absent. */
export interface RawUiPreferences {
	calendarView?: string | null;
	circleFormat?: string | null;
	listFilter?: string | null;
}

const oneOf = <T extends string>(
	allowed: readonly T[],
	value: string | null | undefined
): T | null => allowed.find((entry) => entry === value) ?? null;

/** Only values this Frontend knows; anything else counts as "not set". */
export const readUiPreferences = (
	raw?: RawUiPreferences | null
): UiPreferences => ({
	calendarView: oneOf(DESKTOP_VIEWS, raw?.calendarView),
	circleFormat: oneOf(CIRCLE_FORMATS, raw?.circleFormat),
	listFilter: oneOf(LIST_FILTERS, raw?.listFilter)
});

/**
 * Sends one changed field; `null` clears it on the server (empty string).
 * The API module loads on first save, so readers of the preferences (the
 * route config, the session list) stay free of the fetch layer.
 */
export const saveUiPreference = async <K extends keyof UiPreferences>(
	key: K,
	value: UiPreferences[K]
) => {
	const { apiPatchUserData } = await import('../api/apiPatchUserData');
	return apiPatchUserData({ uiPreferences: { [key]: value ?? '' } });
};

/** Below the shared $fromMedium (600 px): the calendar's phone views. */
const PHONE_MAX_WIDTH = 599;

/**
 * The calendar's first view: the favourite, or `undefined` for the
 * calendar's own default (the list). A phone has no five- or seven-day grid,
 * so there a week favourite opens as three days. A tablet keeps both week
 * views (CalendarPage restricts the views by `phone`, not by `compact`).
 */
export const favouriteCalendarView = (
	prefs: UiPreferences,
	phone = typeof window !== 'undefined' &&
		!!window.matchMedia?.(`(max-width: ${PHONE_MAX_WIDTH}px)`).matches
): CalendarViewName | undefined => {
	const view = prefs.calendarView;
	if (!view) return undefined;
	if (phone && !COMPACT_VIEWS.includes(view)) return 'threeDays';
	return view;
};
