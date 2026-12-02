import React from 'react';
import {
	Stack,
	ToggleButton,
	ToggleButtonGroup,
	Typography
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import CheckIcon from '@mui/icons-material/Check';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import { Headline } from '../headline/Headline';
import { useTimelineSettings } from '../../hooks/useTimelineSettings';
import {
	TIMELINE_SETTING_OPTIONS,
	type TimelineSettings as TimelineSettingsValue
} from '../../utils/timelineSettings/model';
import { TimelineSettingsPreview } from './TimelineSettingsPreview';
import { optionIconFor } from './timelineSettingsIcons';
import './timelineSettings.scss';

type SettingKey = keyof typeof TIMELINE_SETTING_OPTIONS;

/** Order on the page (ADR-021 §6); the "Jetzt" variant only while it is tested. */
const GROUPS: SettingKey[] = ['scrollModel', 'reveal', 'pastDate'];

/**
 * "Anzeige" → appointments in the conversation list (ADR-021). Clients and
 * counsellors alike; stored in Matrix account data, so it follows the
 * person to every device.
 */
export const TimelineSettings = () => {
	const { t } = useTranslation();
	const { settings, canWrite, writeFailed, update } = useTimelineSettings();
	return (
		<Stack
			spacing={1}
			data-cy="timeline-settings"
			data-tour-target="settings-timeline"
		>
			<div className="profile__content__title">
				<Headline
					text={t('timelineSettings.title')}
					semanticLevel="5"
				/>
			</div>
			<div className="timelineSettings__intro">
				<TimelineSettingsPreview settings={settings} />
				<Typography variant="body2" color="text.secondary">
					{t('timelineSettings.description')}
				</Typography>
			</div>
			{/* #2558 (Frank): no radio lists. MUI toggle buttons (aria-pressed)
			    drawn as icon tiles side by side, one row per setting, and a
			    check on the chosen tile (not colour alone). */}
			{GROUPS.map((key) => {
				const options = TIMELINE_SETTING_OPTIONS[key];
				const choose = (value: string) =>
					update({ [key]: value } as Partial<TimelineSettingsValue>);
				return (
					<fieldset
						key={key}
						className="timelineSettings__group"
						disabled={!canWrite}
					>
						<legend
							className="timelineSettings__legend"
							id={`timelineSettings-${key}-legend`}
						>
							{t(`timelineSettings.${key}.legend`)}
						</legend>
						<ToggleButtonGroup
							exclusive
							aria-labelledby={`timelineSettings-${key}-legend`}
							aria-describedby={`timelineSettings-${key}-hint`}
							className={`timelineSettings__pills timelineSettings__pills--${options.length}`}
							value={settings[key]}
							disabled={!canWrite}
							onChange={(_, value: string | null) => {
								if (value) choose(value);
							}}
						>
							{options.map((value) => {
								const checked = settings[key] === value;
								const Icon = optionIconFor(key, value);
								return (
									<ToggleButton
										key={value}
										value={value}
										disableRipple
										className="timelineSettings__pill"
										data-cy={`timelineSettings-${key}-${value}`}
									>
										{Icon && (
											<Icon
												className="timelineSettings__pillIcon"
												aria-hidden="true"
											/>
										)}
										<span className="timelineSettings__pillLabel">
											{t(
												`timelineSettings.${key}.${value}`
											)}
										</span>
										{checked && (
											<CheckIcon
												className="timelineSettings__pillCheck"
												aria-hidden="true"
											/>
										)}
									</ToggleButton>
								);
							})}
						</ToggleButtonGroup>
						{/* What the chosen option does, in one plain sentence. */}
						<p
							className="timelineSettings__hint"
							id={`timelineSettings-${key}-hint`}
							data-cy={`timelineSettings-${key}-hint`}
							aria-live="polite"
						>
							<InfoOutlinedIcon
								className="timelineSettings__hintIcon"
								aria-hidden="true"
							/>
							{t(`timelineSettings.${key}.${settings[key]}Hint`)}
						</p>
					</fieldset>
				);
			})}
			{writeFailed && (
				<Typography variant="body2" color="error" role="alert">
					{t('timelineSettings.writeFailed')}
				</Typography>
			)}
		</Stack>
	);
};
