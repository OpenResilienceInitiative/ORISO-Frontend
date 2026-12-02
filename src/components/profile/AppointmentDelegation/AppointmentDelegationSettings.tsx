import * as React from 'react';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { IconButton, ToggleButton, ToggleButtonGroup } from '@mui/material';
import ApartmentOutlinedIcon from '@mui/icons-material/ApartmentOutlined';
import CheckIcon from '@mui/icons-material/Check';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import GroupsOutlinedIcon from '@mui/icons-material/GroupsOutlined';
import HowToRegOutlinedIcon from '@mui/icons-material/HowToRegOutlined';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import PersonOffOutlinedIcon from '@mui/icons-material/PersonOffOutlined';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import { Headline } from '../../headline/Headline';
import { Text } from '../../text/Text';
import { UserAvatar } from '../../message/UserAvatar';
import { OrisoTextField } from '../../form/OrisoTextField';
import {
	filterPersonOptions,
	OrisoPersonOption,
	OrisoPersonSelect
} from '../../form/OrisoPersonSelect';
import {
	addSelected,
	APPOINTMENT_DELEGATION_MODES,
	AppointmentDelegationCentre,
	AppointmentDelegationMode,
	AppointmentDelegationRule,
	AppointmentDelegationValue,
	COLLEAGUE_SEARCH_THRESHOLD,
	delegatesFor,
	removeSelected,
	ruleForCentre,
	toggleException,
	withMode
} from './appointmentDelegationModel';
// The mode choice is the display filter's M3 segmented button (Frank, #2712).
import { segmentedSx } from '../../displayFilter/segmentedButtonSx';
import '../../timelineSettings/timelineSettings.scss';
import './appointmentDelegation.styles.scss';

const MODE_ICONS: Record<AppointmentDelegationMode, React.ElementType> = {
	agency: GroupsOutlinedIcon,
	selected: HowToRegOutlinedIcon
};

const AVATAR_SIZE = 24;

/**
 * The shared segmented button, plus: both halves equally wide in one row on
 * desktop; stacked, full width and a little taller on a phone. A label that
 * is too long for its half ends in an ellipsis (the full text stays the
 * accessible name).
 */
const MODE_SX = {
	...segmentedSx,
	'display': 'flex',
	'width': '100%',
	'maxWidth': 480,
	'& .MuiToggleButton-root': {
		...segmentedSx['& .MuiToggleButton-root'],
		flex: '1 1 0',
		minWidth: 0,
		minHeight: 40,
		gap: '8px',
		fontSize: 14,
		lineHeight: '20px',
		letterSpacing: '0.1px'
	},
	'@media (max-width: 599.95px)': {
		'flexDirection': 'column',
		'maxWidth': 'none',
		'borderRadius': '20px',
		'& .MuiToggleButton-root': {
			minHeight: 48
		},
		'& .MuiToggleButton-root + .MuiToggleButton-root': {
			borderLeft: 0,
			borderTop: '1px solid var(--m3-outline, #74777f)'
		}
	}
} as const;

const PersonAvatar = ({ person }: { person: OrisoPersonOption }) => (
	<span className="appointmentDelegation__avatar" aria-hidden="true">
		<UserAvatar
			username={person.avatar?.username ?? person.name}
			displayName={person.name}
			userId={person.avatar?.userId ?? person.id}
			choice={person.avatar?.choice}
			size={AVATAR_SIZE}
			ring={false}
			outline={false}
		/>
	</span>
);

export interface AppointmentDelegationSettingsProps {
	/** Every centre the counsellor belongs to; one section each. */
	centres: AppointmentDelegationCentre[];
	/** Stored rules per centre id; a missing centre is "whole centre". */
	value: AppointmentDelegationValue;
	onChange: (centreId: string, rule: AppointmentDelegationRule) => void;
	/** While the setting loads or saves. */
	disabled?: boolean;
}

/**
 * #2712 (ADR-023) "Termine verwalten lassen": who may cancel or re-propose
 * the counsellor's appointments when she drops out. Per centre: the whole
 * centre (default) minus exceptions, or only selected colleagues. Authorised
 * colleagues never see case content through this.
 *
 * Controlled and backend-free: the caller stores the rules.
 */
export const AppointmentDelegationSettings = ({
	centres,
	value,
	onChange,
	disabled
}: AppointmentDelegationSettingsProps) => {
	const { t } = useTranslation();
	const several = centres.length > 1;
	return (
		<div
			className="appointmentDelegation"
			data-testid="appointment-delegation"
		>
			<div className="profile__content__title">
				<Headline
					text={t('profile.appointmentDelegation.title')}
					semanticLevel="5"
				/>
				<Text
					text={t('profile.appointmentDelegation.description')}
					type="standard"
					className="tertiary"
				/>
			</div>
			{several && (
				<p className="appointmentDelegation__intro">
					{t('profile.appointmentDelegation.severalCentres')}
				</p>
			)}
			{centres.map((centre) => (
				<CentreSection
					key={centre.id}
					centre={centre}
					showName={several}
					rule={ruleForCentre(value, centre.id)}
					disabled={disabled}
					onChange={(rule) => onChange(centre.id, rule)}
				/>
			))}
			<p
				className="appointmentDelegation__note"
				data-testid="appointment-delegation-note"
			>
				<InfoOutlinedIcon
					className="appointmentDelegation__noteIcon"
					aria-hidden="true"
				/>
				<span>{t('profile.appointmentDelegation.note')}</span>
			</p>
		</div>
	);
};

interface CentreSectionProps {
	centre: AppointmentDelegationCentre;
	showName: boolean;
	rule: AppointmentDelegationRule;
	disabled?: boolean;
	onChange: (rule: AppointmentDelegationRule) => void;
}

const CentreSection = ({
	centre,
	showName,
	rule,
	disabled,
	onChange
}: CentreSectionProps) => {
	const { t } = useTranslation();
	const id = useId();
	const nameId = `${id}-name`;
	const legendId = `${id}-mode-legend`;
	const hintId = `${id}-mode-hint`;
	return (
		<section
			className="appointmentDelegation__centre"
			aria-labelledby={showName ? nameId : undefined}
			data-testid={`appointment-delegation-centre-${centre.id}`}
		>
			{showName && (
				<h6 className="appointmentDelegation__centreName" id={nameId}>
					<ApartmentOutlinedIcon
						className="appointmentDelegation__centreIcon"
						aria-hidden="true"
					/>
					{centre.name}
				</h6>
			)}
			<fieldset className="timelineSettings__group" disabled={disabled}>
				<legend className="timelineSettings__legend" id={legendId}>
					{t('profile.appointmentDelegation.modeLegend')}
				</legend>
				<ToggleButtonGroup
					exclusive
					aria-labelledby={
						showName ? `${nameId} ${legendId}` : legendId
					}
					aria-describedby={hintId}
					className="appointmentDelegation__modes"
					sx={MODE_SX}
					value={rule.mode}
					disabled={disabled}
					onChange={(_, mode: AppointmentDelegationMode | null) => {
						if (mode) onChange(withMode(rule, mode));
					}}
				>
					{APPOINTMENT_DELEGATION_MODES.map((mode) => {
						const Icon = MODE_ICONS[mode];
						return (
							<ToggleButton
								key={mode}
								value={mode}
								disableRipple
								className="appointmentDelegation__mode"
								data-testid={`appointment-delegation-mode-${mode}`}
							>
								{rule.mode === mode ? (
									<CheckIcon
										className="appointmentDelegation__modeIcon"
										aria-hidden="true"
									/>
								) : (
									<Icon
										className="appointmentDelegation__modeIcon"
										aria-hidden="true"
									/>
								)}
								<span className="appointmentDelegation__modeLabel">
									{t(
										`profile.appointmentDelegation.mode.${mode}`
									)}
								</span>
							</ToggleButton>
						);
					})}
				</ToggleButtonGroup>
				<p
					className="timelineSettings__hint"
					id={hintId}
					aria-live="polite"
				>
					{t(`profile.appointmentDelegation.mode.${rule.mode}Hint`)}
				</p>
			</fieldset>
			{centre.colleagues.length === 0 ? (
				<p className="appointmentDelegation__empty">
					{t('profile.appointmentDelegation.noColleagues')}
				</p>
			) : rule.mode === 'agency' ? (
				<ExceptionList
					centre={centre}
					rule={rule}
					disabled={disabled}
					onChange={onChange}
				/>
			) : (
				<SelectedPeople
					centre={centre}
					rule={rule}
					disabled={disabled}
					onChange={onChange}
				/>
			)}
		</section>
	);
};

type ModeBodyProps = Omit<CentreSectionProps, 'showName'>;

/**
 * Whole centre: every colleague as a filter chip, on by default. Turning one
 * off makes her an exception. Not colour alone: an allowed chip shows the
 * avatar and a check, an exception a crossed-out person and struck name.
 */
const ExceptionList = ({ centre, rule, disabled, onChange }: ModeBodyProps) => {
	const { t } = useTranslation();
	const id = useId();
	const [query, setQuery] = useState('');
	const searchable = centre.colleagues.length >= COLLEAGUE_SEARCH_THRESHOLD;
	const shown = searchable
		? filterPersonOptions(centre.colleagues, query)
		: centre.colleagues;
	const allowed = delegatesFor(rule, centre.colleagues).length;
	return (
		<fieldset
			className="appointmentDelegation__group"
			disabled={disabled}
			aria-describedby={`${id}-hint`}
			data-testid="appointment-delegation-exceptions"
		>
			<legend className="timelineSettings__legend">
				{/* A pressed chip means "allowed", so the group is named for that. */}
				{t('profile.appointmentDelegation.selected.legend')}
			</legend>
			<div className="appointmentDelegation__groupHead">
				<p className="appointmentDelegation__hint" id={`${id}-hint`}>
					{t('profile.appointmentDelegation.exceptions.hint')}
				</p>
				<span
					className="appointmentDelegation__count"
					aria-live="polite"
					data-testid="appointment-delegation-count"
				>
					{t('profile.appointmentDelegation.exceptions.summary', {
						allowed,
						total: centre.colleagues.length
					})}
				</span>
			</div>
			{searchable && (
				<OrisoTextField
					id={`${id}-search`}
					type="search"
					size="small"
					fullWidth
					className="appointmentDelegation__search"
					label={t('profile.appointmentDelegation.exceptions.search')}
					value={query}
					onChange={(event) => setQuery(event.target.value)}
					InputProps={{
						startAdornment: (
							<SearchRoundedIcon
								className="appointmentDelegation__searchIcon"
								aria-hidden="true"
							/>
						)
					}}
				/>
			)}
			{shown.length === 0 ? (
				<output className="appointmentDelegation__empty">
					{t('profile.appointmentDelegation.exceptions.noMatches')}
				</output>
			) : (
				<ul className="appointmentDelegation__chips">
					{shown.map((person) => {
						const isAllowed = !rule.excludedIds.includes(person.id);
						return (
							<li key={person.id}>
								<button
									type="button"
									className="appointmentDelegation__person appointmentDelegation__person--toggle"
									aria-pressed={isAllowed}
									disabled={disabled}
									data-testid={`appointment-delegation-person-${person.id}`}
									onClick={() =>
										onChange(
											toggleException(rule, person.id)
										)
									}
								>
									{isAllowed ? (
										<PersonAvatar person={person} />
									) : (
										<PersonOffOutlinedIcon
											className="appointmentDelegation__personOff"
											aria-hidden="true"
										/>
									)}
									<span className="appointmentDelegation__name">
										{person.name}
									</span>
									{isAllowed && (
										<CheckIcon
											className="appointmentDelegation__check"
											aria-hidden="true"
										/>
									)}
								</button>
							</li>
						);
					})}
				</ul>
			)}
		</fieldset>
	);
};

/**
 * Selected colleagues: the shared person picker adds people, who show as
 * removable chips. After a pick the picker is fresh and keeps the focus, so
 * several people can be added in a row by keyboard.
 */
const SelectedPeople = ({
	centre,
	rule,
	disabled,
	onChange
}: ModeBodyProps) => {
	const { t } = useTranslation();
	const id = useId();
	const pickerId = `${id}-picker`;
	const [pickerKey, setPickerKey] = useState(0);
	const selected = delegatesFor(rule, centre.colleagues);
	const available = centre.colleagues.filter(
		(colleague) => !rule.selectedIds.includes(colleague.id)
	);
	// The save after a pick disables the picker; focus it again once it is
	// enabled, so keyboard users can keep adding people on a slow network.
	const focusPending = useRef(false);
	const focusPicker = () => {
		focusPending.current = true;
	};
	useEffect(() => {
		if (!focusPending.current || disabled) return;
		const frame = window.requestAnimationFrame(() => {
			const picker = document.getElementById(pickerId);
			if (
				!picker ||
				(picker instanceof HTMLInputElement && picker.disabled)
			)
				return;
			picker.focus();
			focusPending.current = false;
		});
		return () => window.cancelAnimationFrame(frame);
	});
	return (
		<fieldset
			className="appointmentDelegation__group"
			disabled={disabled}
			data-testid="appointment-delegation-selected"
		>
			<legend className="timelineSettings__legend">
				{t('profile.appointmentDelegation.selected.legend')}
			</legend>
			<OrisoPersonSelect
				key={pickerKey}
				id={pickerId}
				label={t('profile.appointmentDelegation.selected.picker')}
				options={available}
				value=""
				disabled={disabled}
				data-testid="appointment-delegation-picker"
				onChange={(personId) => {
					if (!personId) return;
					onChange(addSelected(rule, personId));
					setPickerKey((key) => key + 1);
					focusPicker();
				}}
			/>
			{selected.length === 0 ? (
				<p className="appointmentDelegation__empty">
					{t('profile.appointmentDelegation.selected.empty')}
				</p>
			) : (
				<ul className="appointmentDelegation__chips">
					{selected.map((person) => (
						<li
							key={person.id}
							className="appointmentDelegation__person appointmentDelegation__person--removable"
							data-testid={`appointment-delegation-chip-${person.id}`}
						>
							<PersonAvatar person={person} />
							<span className="appointmentDelegation__name">
								{person.name}
							</span>
							<IconButton
								size="small"
								className="appointmentDelegation__remove"
								disabled={disabled}
								aria-label={t(
									'profile.appointmentDelegation.selected.remove',
									{ name: person.name }
								)}
								onClick={() => {
									onChange(removeSelected(rule, person.id));
									focusPicker();
								}}
							>
								<CloseRoundedIcon fontSize="small" />
							</IconButton>
						</li>
					))}
				</ul>
			)}
		</fieldset>
	);
};
