import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { Autocomplete, TextField } from '@mui/material';
import { UserAvatar } from '../message/UserAvatar';
import type { AvatarChoice } from '../../utils/avatarChoice';
import {
	orisoInputColors,
	orisoSelectMenuProps,
	orisoSelectSx
} from './orisoInputDesign';

/**
 * One person the user can pick: a colleague, a counsellor, an advice seeker.
 * `secondary` is the line that tells two people of the same name apart
 * (username, counselling centre, role). `keywords` are searched as well but
 * never shown, e.g. an e-mail address the list should not print.
 */
export interface OrisoPersonOption {
	id: string;
	name: string;
	secondary?: string;
	keywords?: string[];
	/**
	 * Drives the avatar. Without it the option's `id` seeds the same default
	 * animal the person gets everywhere else (`UserAvatar`).
	 */
	avatar?: {
		userId?: string;
		username?: string;
		choice?: AvatarChoice | null;
	};
	disabled?: boolean;
	/**
	 * Replaces the avatar for a row that is not a person, e.g. "Neue Person
	 * per Direkteinladung …" with its icon.
	 */
	leading?: React.ReactNode;
}

export interface OrisoPersonSelectProps {
	'label': string;
	'options': OrisoPersonOption[];
	/** The chosen option's id; `''` when nobody is chosen. */
	'value': string;
	'onChange': (id: string) => void;
	/** Shown in the empty field. Defaults to "Name oder Benutzername …"; e-mail is searched too. */
	'placeholder'?: string;
	/** Shown when the search matches nobody. */
	'noOptionsText'?: string;
	'helperText'?: React.ReactNode;
	'error'?: boolean;
	'disabled'?: boolean;
	'id'?: string;
	/** Put on the field root; the combobox is the input inside it. */
	'data-testid'?: string;
}

const AVATAR_SIZE = 32;

/** Lower case, without accents, so "Ayse" finds "Ayşe" and "muller" "Müller". */
export const normalizePersonSearch = (value: string): string =>
	value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export const personSearchText = (option: OrisoPersonOption): string =>
	normalizePersonSearch(
		[option.name, option.secondary, ...(option.keywords ?? [])]
			.filter(Boolean)
			.join(' ')
	);

export const filterPersonOptions = (
	options: OrisoPersonOption[],
	query: string
): OrisoPersonOption[] => {
	// Every word typed must match somewhere: "simp hugo" finds Hugo Simpson.
	const words = normalizePersonSearch(query).split(/\s+/).filter(Boolean);
	if (words.length === 0) return options;
	return options.filter((option) => {
		const haystack = personSearchText(option);
		return words.every((word) => haystack.includes(word));
	});
};

const PersonAvatar = ({ option }: { option: OrisoPersonOption }) => (
	<span
		className="orisoPersonSelect__avatar"
		aria-hidden="true"
		style={{
			display: 'inline-flex',
			alignItems: 'center',
			justifyContent: 'center',
			width: AVATAR_SIZE,
			height: AVATAR_SIZE,
			flexShrink: 0,
			color: orisoInputColors.onSurfaceVariant
		}}
	>
		{option.leading ?? (
			<UserAvatar
				username={option.avatar?.username ?? option.name}
				displayName={option.name}
				userId={option.avatar?.userId ?? option.id}
				choice={option.avatar?.choice}
				size={AVATAR_SIZE}
				ring={false}
				outline={false}
			/>
		)}
	</span>
);

/**
 * The shared person picker (FE, Frank 2026-12-01): a searchable combobox for
 * every place that asks "which person?" — handover, appointments, supervision,
 * internal chats. Type part of a name, username or e-mail; each row carries
 * the person's avatar and a second line, so two people of the same name can
 * be told apart. Keyboard: type, arrows, Enter, Escape (MUI Autocomplete).
 * Colours come from the form tokens, so light, dark and high contrast follow
 * the theme like every other field.
 */
export const OrisoPersonSelect = ({
	label,
	options,
	value,
	onChange,
	placeholder,
	noOptionsText,
	helperText,
	error,
	disabled,
	id,
	'data-testid': testId
}: OrisoPersonSelectProps) => {
	const { t } = useTranslation();
	const fallbackId = React.useId();
	const inputId = id || fallbackId;
	const selected = options.find((option) => option.id === value) ?? null;
	// Under the field, the chosen person's second line keeps saying which of
	// two same-named people was picked; a real helper text or error wins.
	const supportingText = helperText ?? selected?.secondary;
	const helperId = supportingText ? `${inputId}-helper` : undefined;

	return (
		<Autocomplete<OrisoPersonOption, false, false, false>
			id={inputId}
			data-testid={testId}
			className="orisoPersonSelect"
			options={options}
			value={selected}
			disabled={disabled}
			openOnFocus
			autoHighlight
			handleHomeEndKeys
			fullWidth
			onChange={(_event, next) => onChange(next?.id ?? '')}
			isOptionEqualToValue={(option, current) => option.id === current.id}
			getOptionLabel={(option) => option.name}
			// Keyed by id: two people of the same name are two rows.
			getOptionKey={(option) => option.id}
			getOptionDisabled={(option) => Boolean(option.disabled)}
			filterOptions={(list, state) =>
				// Reopening with a person chosen shows everyone, not just them.
				selected && state.inputValue === selected.name
					? list
					: filterPersonOptions(list, state.inputValue)
			}
			noOptionsText={noOptionsText ?? t('form.personSelect.noMatches')}
			clearText={t('form.personSelect.clear')}
			openText={t('form.personSelect.open')}
			closeText={t('form.personSelect.close')}
			sx={{
				...orisoSelectSx,
				'& .MuiOutlinedInput-root': {
					...orisoSelectSx['& .MuiOutlinedInput-root'],
					paddingLeft: selected ? '12px' : undefined
				},
				'& .MuiAutocomplete-popupIndicator, & .MuiAutocomplete-clearIndicator':
					{ color: orisoInputColors.onSurfaceVariant },
				'& .orisoPersonSelect__avatar': {
					display: 'inline-flex',
					marginRight: '4px'
				}
			}}
			slotProps={{
				popper: { sx: orisoSelectMenuProps.sx },
				paper: {
					sx: {
						...orisoSelectMenuProps.PaperProps.sx,
						'& .MuiAutocomplete-noOptions': {
							color: orisoInputColors.onSurfaceVariant
						},
						'& .MuiAutocomplete-option': {
							gap: '12px',
							minHeight: '56px',
							color: orisoInputColors.onSurface
						},
						'& .MuiAutocomplete-option.Mui-focused': {
							backgroundColor: orisoInputColors.hoverLayer
						},
						'& .MuiAutocomplete-option[aria-selected="true"], & .MuiAutocomplete-option[aria-selected="true"].Mui-focused':
							{
								backgroundColor: orisoInputColors.selectedLayer
							},
						'& .MuiAutocomplete-option.Mui-focusVisible': {
							outline: `2px solid ${orisoInputColors.focus}`,
							outlineOffset: '-2px'
						}
					}
				}
			}}
			renderOption={(props, option) => {
				// `key` is the id (getOptionKey), not the label.
				// SAFETY: MUI 5 hands the row key inside `props` at runtime but
				// leaves it out of the type; React needs it on the element.
				const { key, ...rest } = props as typeof props & {
					key: React.Key;
				};
				return (
					<li key={key} {...rest} data-testid="person-select-option">
						<PersonAvatar option={option} />
						<span className="orisoPersonSelect__text">
							<span
								className="orisoPersonSelect__name"
								style={{
									display: 'block',
									fontSize: 16,
									lineHeight: '24px'
								}}
							>
								{option.name}
							</span>
							{option.secondary && (
								<span
									className="orisoPersonSelect__secondary"
									style={{
										display: 'block',
										fontSize: 13,
										lineHeight: '18px',
										color: orisoInputColors.onSurfaceVariant
									}}
								>
									{option.secondary}
								</span>
							)}
						</span>
					</li>
				);
			}}
			renderInput={(params) => (
				<TextField
					{...params}
					label={label}
					placeholder={
						selected
							? undefined
							: (placeholder ??
								t('form.personSelect.placeholder'))
					}
					error={error}
					helperText={supportingText}
					FormHelperTextProps={{ id: helperId }}
					InputProps={{
						...params.InputProps,
						startAdornment: selected ? (
							<PersonAvatar option={selected} />
						) : undefined
					}}
					inputProps={{
						...params.inputProps,
						'aria-describedby': helperId
					}}
				/>
			)}
		/>
	);
};
