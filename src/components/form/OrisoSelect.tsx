import * as React from 'react';
import { useTranslation } from 'react-i18next';
import {
	Checkbox,
	Chip,
	FormControl,
	FormHelperText,
	FormLabel,
	InputLabel,
	ListItemText,
	ListSubheader,
	MenuItem,
	OutlinedInput,
	Select,
	SelectChangeEvent,
	SelectProps,
	TextField
} from '@mui/material';
import {
	orisoInputColors,
	orisoSelectLabelAboveSx,
	orisoSelectMenuProps,
	orisoSelectSx
} from './orisoInputDesign';

export interface OrisoSelectOption {
	value: string;
	label: React.ReactNode;
	disabled?: boolean;
}

export interface OrisoSelectProps
	extends Omit<
		SelectProps<string>,
		'multiple' | 'onChange' | 'value' | 'variant'
	> {
	label: string;
	options: OrisoSelectOption[];
	value: string;
	helperText?: React.ReactNode;
	error?: boolean;
	/**
	 * Puts the label above the field instead of floating inside it. For
	 * question forms, where the label is a whole sentence that a floating
	 * label would cut off on a phone.
	 */
	labelAbove?: boolean;
	/** Shown in the empty field; only with `labelAbove`. */
	placeholder?: string;
	onChange?: (
		event: SelectChangeEvent<string>,
		child: React.ReactNode
	) => void;
}

export interface OrisoMultiSelectProps
	extends Omit<
		SelectProps<string[]>,
		'multiple' | 'onChange' | 'value' | 'variant'
	> {
	label: string;
	options: OrisoSelectOption[];
	value: string[];
	helperText?: React.ReactNode;
	error?: boolean;
	searchable?: boolean;
	searchPlaceholder?: string;
	onChange?: (
		event: SelectChangeEvent<string[]>,
		child: React.ReactNode
	) => void;
}

const optionLabelText = (label: React.ReactNode): string => {
	if (typeof label === 'string' || typeof label === 'number') {
		return String(label);
	}

	return '';
};

export const optionMatchesSearch = (
	option: OrisoSelectOption,
	query: string
): boolean => {
	const needle = query.trim().toLowerCase();

	if (!needle) {
		return true;
	}

	return optionLabelText(option.label).toLowerCase().includes(needle);
};

const useSelectId = (id?: string) => {
	const fallbackId = React.useId();

	return id || fallbackId;
};

export const OrisoSelect = ({
	label,
	options,
	value,
	helperText,
	error,
	id,
	fullWidth = true,
	labelAbove = false,
	placeholder,
	onChange,
	SelectDisplayProps,
	'aria-describedby': ariaDescribedBy,
	...props
}: OrisoSelectProps) => {
	const selectId = useSelectId(id);
	const labelId = `${selectId}-label`;
	const helperId = helperText ? `${selectId}-helper` : undefined;
	const describedBy = [
		ariaDescribedBy,
		SelectDisplayProps?.['aria-describedby'],
		helperId
	]
		.filter(
			(entry): entry is string =>
				typeof entry === 'string' && entry.length > 0
		)
		.join(' ');
	const placeholderLabel = (selected: string) =>
		options.find((option) => option.value === selected)?.label ?? (
			<span className="orisoSelect__placeholder">{placeholder}</span>
		);

	return (
		<FormControl
			fullWidth={fullWidth}
			error={error}
			disabled={props.disabled}
			sx={
				labelAbove
					? {
							...orisoSelectSx,
							'mt': 0,
							'& .orisoSelect__placeholder': {
								color: orisoInputColors.onSurfaceVariant
							}
						}
					: orisoSelectSx
			}
		>
			{labelAbove ? (
				<FormLabel id={labelId} sx={orisoSelectLabelAboveSx}>
					{label}
				</FormLabel>
			) : (
				<InputLabel id={labelId}>{label}</InputLabel>
			)}
			<Select
				{...props}
				id={selectId}
				labelId={labelId}
				value={value}
				label={labelAbove ? undefined : label}
				variant="outlined"
				input={<OutlinedInput label={labelAbove ? undefined : label} />}
				SelectDisplayProps={{
					...SelectDisplayProps,
					'aria-invalid':
						SelectDisplayProps?.['aria-invalid'] ??
						(error ? true : undefined),
					...(describedBy ? { 'aria-describedby': describedBy } : {})
				}}
				MenuProps={props.MenuProps ?? orisoSelectMenuProps}
				{...(labelAbove && placeholder
					? { displayEmpty: true, renderValue: placeholderLabel }
					: {})}
				onChange={onChange}
			>
				{options.map((option) => (
					<MenuItem
						key={option.value}
						value={option.value}
						disabled={option.disabled}
					>
						{option.label}
					</MenuItem>
				))}
			</Select>
			{helperText && (
				<FormHelperText id={helperId}>{helperText}</FormHelperText>
			)}
		</FormControl>
	);
};

export const OrisoMultiSelect = ({
	label,
	options,
	value,
	helperText,
	error,
	id,
	fullWidth = true,
	onChange,
	searchable = false,
	searchPlaceholder,
	...props
}: OrisoMultiSelectProps) => {
	const { t } = useTranslation();
	const resolvedSearch = searchPlaceholder ?? t('form.select.search');
	const selectId = useSelectId(id);
	const labelId = `${selectId}-label`;
	const searchId = `${selectId}-search`;
	const [searchQuery, setSearchQuery] = React.useState('');
	const labelByValue = new Map(
		options.map((option) => [option.value, option.label])
	);
	const visibleOptions = searchable
		? options.filter((option) => optionMatchesSearch(option, searchQuery))
		: options;
	const menuProps = searchable
		? {
				...(props.MenuProps ?? orisoSelectMenuProps),
				autoFocus: false,
				disableAutoFocusItem: true
			}
		: (props.MenuProps ?? orisoSelectMenuProps);

	return (
		<FormControl
			fullWidth={fullWidth}
			error={error}
			disabled={props.disabled}
			sx={orisoSelectSx}
		>
			<InputLabel id={labelId}>{label}</InputLabel>
			<Select
				{...props}
				multiple
				id={selectId}
				labelId={labelId}
				value={value}
				label={label}
				variant="outlined"
				input={<OutlinedInput label={label} />}
				MenuProps={menuProps}
				onChange={onChange}
				{...(searchable ? { onClose: () => setSearchQuery('') } : {})}
				renderValue={(selected) => (
					<span className="orisoMultiSelectValue">
						{selected.map((selectedValue) => (
							<Chip
								key={selectedValue}
								label={labelByValue.get(selectedValue)}
								size="small"
								sx={{
									height: 28,
									borderRadius: '999px',
									backgroundColor:
										orisoInputColors.selectedLayer,
									color: orisoInputColors.primaryText,
									fontSize: 13,
									fontWeight: 500
								}}
							/>
						))}
					</span>
				)}
			>
				{searchable && (
					<ListSubheader
						sx={{
							backgroundColor: orisoInputColors.surface,
							lineHeight: 'normal',
							py: 1,
							px: 1.5
						}}
					>
						<TextField
							id={searchId}
							size="small"
							fullWidth
							autoFocus
							autoComplete="off"
							placeholder={resolvedSearch}
							value={searchQuery}
							inputProps={{ 'aria-label': resolvedSearch }}
							onChange={(event) =>
								setSearchQuery(event.target.value)
							}
							onClick={(event) => event.stopPropagation()}
							onMouseDown={(event) => event.stopPropagation()}
							onKeyDown={(event) => {
								if (event.key !== 'Escape') {
									event.stopPropagation();
								}
							}}
						/>
					</ListSubheader>
				)}
				{visibleOptions.map((option) => (
					<MenuItem
						key={option.value}
						value={option.value}
						disabled={option.disabled}
					>
						{/* #1338: the option carries the selection; the box only
						    shows it. Inert keeps its input out of the focus and
						    accessibility tree, and clicks fall through to the option. */}
						<Checkbox
							checked={value.includes(option.value)}
							inputProps={{ inert: true }}
							sx={{
								'color': orisoInputColors.onSurfaceVariant,
								'&.Mui-checked': {
									color: orisoInputColors.primaryText
								}
							}}
						/>
						<ListItemText primary={option.label} />
					</MenuItem>
				))}
			</Select>
			{helperText && <FormHelperText>{helperText}</FormHelperText>}
		</FormControl>
	);
};
