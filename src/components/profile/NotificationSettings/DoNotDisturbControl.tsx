import * as React from 'react';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ToggleButton, ToggleButtonGroup } from '@mui/material';
import CheckIcon from '@mui/icons-material/Check';
import { Headline } from '../../headline/Headline';
import { Text } from '../../text/Text';
import { apiSetDoNotDisturb } from '../../../api/apiDoNotDisturb';
import {
	computeDndUntil,
	DND_OPTIONS,
	DndChoice,
	DndOption,
	selectedDndOption
} from './dndHelpers';
// W11 / L-W1: the same pills as "Anzeige" (#2558), not bare browser buttons.
import '../../timelineSettings/timelineSettings.scss';

/* ------------------------------------------------------------------ *
 * Presentational
 * ------------------------------------------------------------------ */

export interface DoNotDisturbControlViewProps {
	/** ISO timestamp DND lasts until, or null when off. */
	dndUntil: string | null;
	/** The option picked on this device, with the end time it produced. */
	choice?: DndChoice | null;
	onSelect: (option: DndOption) => void;
}

export const DoNotDisturbControlView = ({
	dndUntil,
	choice,
	onSelect
}: DoNotDisturbControlViewProps) => {
	const { t } = useTranslation();
	const now = Date.now();
	const active = !!dndUntil && new Date(dndUntil).getTime() > now;
	const chosen = selectedDndOption(dndUntil, new Date(now), choice);

	return (
		<div
			className="notificationSettings__dnd"
			data-cy="dnd-control"
			data-tour-target="settings-dnd"
		>
			<Headline
				text={t('profile.notifications.dnd.title')}
				semanticLevel="5"
			/>
			<Text
				text={
					active
						? t('profile.notifications.dnd.activeUntil', {
								time: new Date(
									dndUntil as string
								).toLocaleString()
							})
						: t('profile.notifications.dnd.description')
				}
				type="infoLargeAlternative"
			/>
			<div className="timelineSettings__group">
				<ToggleButtonGroup
					exclusive
					aria-label={t('profile.notifications.dnd.title')}
					className="timelineSettings__pills notificationSettings__dndOptions"
					value={chosen}
					onChange={(_, value: DndOption | null) => {
						if (value) onSelect(value);
					}}
				>
					{DND_OPTIONS.map((option) => (
						<ToggleButton
							key={option}
							value={option}
							disableRipple
							className="timelineSettings__pill"
							data-cy={`dnd-option-${option}`}
						>
							{option === chosen && (
								<CheckIcon
									className="timelineSettings__pillCheck"
									aria-hidden="true"
								/>
							)}
							{t(`profile.notifications.dnd.option.${option}`)}
						</ToggleButton>
					))}
				</ToggleButtonGroup>
			</div>
		</div>
	);
};

/* ------------------------------------------------------------------ *
 * Container
 * ------------------------------------------------------------------ */

interface DoNotDisturbControlProps {
	dndUntil: string | null;
	/** Persists into the cross-device notification settings (announcement gate). */
	onChange: (dndUntil: string | null) => void;
}

export const DoNotDisturbControl = ({
	dndUntil,
	onChange
}: DoNotDisturbControlProps) => {
	const [choice, setChoice] = useState<DndChoice | null>(null);
	const handleSelect = useCallback(
		(option: DndOption) => {
			const until = computeDndUntil(option);
			setChoice({ option, until });
			// Cross-device announcement suppression (account data) …
			onChange(until);
			// … and the authoritative server store that also gates emails.
			apiSetDoNotDisturb(until).catch(() => undefined);
		},
		[onChange]
	);

	return (
		<DoNotDisturbControlView
			dndUntil={dndUntil}
			choice={choice}
			onSelect={handleSelect}
		/>
	);
};
