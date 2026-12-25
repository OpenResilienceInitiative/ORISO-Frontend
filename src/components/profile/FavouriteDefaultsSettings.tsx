import * as React from 'react';
import { useContext, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SelectChangeEvent } from '@mui/material/Select';
import { Headline } from '../headline/Headline';
import { Text } from '../text/Text';
import { OrisoSelect } from '../form/OrisoSelect';
import {
	NotificationsContext,
	NOTIFICATION_TYPE_ERROR,
	UserDataContext
} from '../../globalState';
import { DESKTOP_VIEWS } from '../calendar/calendarViews';
import {
	CIRCLE_FORMATS,
	LIST_FILTERS,
	readUiPreferences,
	saveUiPreference,
	UiPreferences
} from '../../utils/uiPreferences';
import './favouriteDefaultsSettings.styles.scss';

/** Empty select value: "no favourite", the area keeps its own default. */
const NONE = 'none';

export interface FavouriteDefaultsSettingsProps {
	/** Stories and tests replace the PATCH; the app uses the UserService. */
	save?: typeof saveUiPreference;
}

/**
 * ORISO-Frontend#2558 E1: "Meine Standards". Per area one favourite the app
 * opens with: calendar view, format of a new Gesprächskreis, the filter of
 * "Meine Gespräche". Stored on the account, so it follows the counsellor to
 * every browser. Each choice saves on its own; a failure uses the normal
 * system message and puts the old value back.
 */
export const FavouriteDefaultsSettings = ({
	save = saveUiPreference
}: FavouriteDefaultsSettingsProps) => {
	const { t } = useTranslation();
	const { userData, reloadUserData } = useContext(UserDataContext);
	const { addNotification } = useContext(NotificationsContext);
	const stored = readUiPreferences(userData?.uiPreferences);
	const [pending, setPending] = useState<UiPreferences>({});
	/* One flag per field: a save in one select never re-enables another. */
	const [saving, setSaving] = useState<
		Partial<Record<keyof UiPreferences, boolean>>
	>({});
	const current: UiPreferences = { ...stored, ...pending };

	const change =
		<K extends keyof UiPreferences>(key: K) =>
		(event: SelectChangeEvent<string>) => {
			// Unknown values (and "none") read as null: no favourite.
			const next = readUiPreferences({ [key]: event.target.value })[key];
			// What was shown before this attempt; a failed save goes back to
			// it, even when an earlier save is confirmed but not re-read yet.
			const hadPending = key in pending;
			const previous = pending[key];
			setPending((before) => ({ ...before, [key]: next }));
			setSaving((before) => ({ ...before, [key]: true }));
			save(key, next)
				.then(
					// Stored on the server: a failed re-read keeps the new
					// value shown and is not a save error.
					() => reloadUserData?.()?.catch(() => undefined),
					() => {
						setPending((before) => {
							const rest = { ...before };
							if (hadPending) rest[key] = previous;
							else delete rest[key];
							return rest;
						});
						addNotification({
							notificationType: NOTIFICATION_TYPE_ERROR,
							title: t('profile.notifications.error.title'),
							text: t('profile.favourites.saveError'),
							closeable: true,
							timeout: 60000
						});
					}
				)
				.finally(() =>
					setSaving((before) => ({ ...before, [key]: false }))
				);
		};

	const none = { value: NONE, label: t('profile.favourites.none') };

	return (
		<div className="favouriteDefaults" data-testid="favourite-defaults">
			<div className="profile__content__title">
				<Headline
					text={t('profile.favourites.title')}
					semanticLevel="5"
				/>
				<Text
					text={t('profile.favourites.description')}
					type="standard"
					className="tertiary"
				/>
			</div>
			<div className="favouriteDefaults__fields">
				<OrisoSelect
					id="favouriteCalendarView"
					label={t('profile.favourites.calendarView')}
					options={[
						none,
						...DESKTOP_VIEWS.map((view) => ({
							value: view,
							label: t(`calendar.views.${view}`)
						}))
					]}
					value={current.calendarView ?? NONE}
					disabled={!!saving.calendarView}
					onChange={change('calendarView')}
				/>
				<OrisoSelect
					id="favouriteCircleFormat"
					label={t('profile.favourites.circleFormat')}
					options={[
						{
							value: NONE,
							label: t('profile.favourites.circleFormatLast')
						},
						...CIRCLE_FORMATS.map((format) => ({
							value: format,
							label: t(
								`groupChat.create.modality.options.${format.toLowerCase()}`
							)
						}))
					]}
					value={current.circleFormat ?? NONE}
					disabled={!!saving.circleFormat}
					onChange={change('circleFormat')}
				/>
				<OrisoSelect
					id="favouriteListFilter"
					label={t('profile.favourites.listFilter')}
					options={[
						{
							value: NONE,
							label: t('profile.favourites.listFilterAll')
						},
						...LIST_FILTERS.map((chip) => ({
							value: chip,
							label: t(`sessionList.toolbar.chips.${chip}`)
						}))
					]}
					value={current.listFilter ?? NONE}
					disabled={!!saving.listFilter}
					onChange={change('listFilter')}
				/>
			</div>
			<Text
				text={t('profile.favourites.everywhere')}
				type="infoSmall"
				className="tertiary favouriteDefaults__note"
			/>
		</div>
	);
};
