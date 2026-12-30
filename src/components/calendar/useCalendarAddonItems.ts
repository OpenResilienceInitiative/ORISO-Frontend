import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { AddonCalendarEntry } from '../../addons/addonCalendar';
import { addonLinkPath, localizedText } from '../../addons/addonLink';
import {
	appTitle,
	findAddonApp,
	useAddonRegistry
} from '../../addons/addonRegistry';
import type { AvailableAddon } from '../../addons/addonTypes';
import type { CalendarAddonItem } from './calendarAddonEvents';

export const ASKER_SESSIONS_BASE_PATH = '/sessions/user/view';
export const CONSULTANT_SESSIONS_BASE_PATH = '/sessions/consultant/sessionView';

export const calendarAddonItem = (
	entry: AddonCalendarEntry,
	addons: AvailableAddon[],
	language: string,
	sessionsBasePath: string
): CalendarAddonItem => {
	const found = findAddonApp(addons, entry.addon, entry.appId);
	return {
		key: `addon:${entry.addon}:${entry.id}`,
		entry,
		title: localizedText(entry.title, language) ?? '',
		source: found ? appTitle(found.app, language) : entry.addon,
		path: addonLinkPath(entry.link, sessionsBasePath)
	};
};

export const useCalendarAddonItems = (
	entries: AddonCalendarEntry[],
	sessionsBasePath: string
): CalendarAddonItem[] => {
	const { i18n } = useTranslation();
	const { addons } = useAddonRegistry();
	const language = i18n.resolvedLanguage || i18n.language;
	return useMemo(
		() =>
			entries.map((entry) =>
				calendarAddonItem(entry, addons, language, sessionsBasePath)
			),
		[entries, addons, language, sessionsBasePath]
	);
};
