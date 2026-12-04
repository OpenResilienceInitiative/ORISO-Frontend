import * as React from 'react';
import { ReactElement } from 'react';
import { Box, Chip, Typography } from '@mui/material';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import { registrationMd3 } from '../registrationDesign/registrationDesign';

export interface RegistrationSelectionChip {
	key: string;
	label: string;
	/** Topic artwork; rendered as a filled round avatar. */
	icon?: string;
	/** Icon component for chips without artwork (the postcode pin). */
	iconNode?: ReactElement;
	/** Fixed-width chips never give up space — the postcode is always 5 digits. */
	fixed?: boolean;
	/** Absent for a pick that cannot be undone here (no ×). */
	onDelete?: () => void;
	deleteAriaLabel?: string;
}

/**
 * The chip roles, all scheme tokens (`var(--m3-…)`), so the chips follow
 * light, dark and every contrast level. The label colour is set explicitly:
 * left unset it falls back to the MUI theme's text colour, which is light ink
 * in the dark scheme and vanished on a light chip (ORISO-Frontend#2833).
 */
export const registrationSelectionChipColors = {
	container: registrationMd3.surface,
	label: registrationMd3.onSurface,
	icon: registrationMd3.onSurfaceVariant,
	outline: registrationMd3.outlineVariant,
	avatarContainer: registrationMd3.surfaceContainer
} as const;

export interface RegistrationSelectionChipsProps {
	chips: RegistrationSelectionChip[];
	/** "Ausgewählt" — shown in the footer placement only. */
	selectedPrefix: string;
	/** Shown in the footer placement when nothing is picked yet. */
	emptyLabel: string;
	/**
	 * `header` is the compact mobile row that sits under the progress row:
	 * 30 pt chips, left aligned, no prefix, no empty state (an empty row would
	 * just cost 38 pt of the 784 pt screen).
	 * `footer` is the existing desktop bar under the form.
	 */
	placement: 'header' | 'footer';
}

/**
 * The user's picks so far, as removable chips. Extracted from `Registration.tsx`
 * so the mobile header and the desktop footer render the same chips instead of
 * two hand-maintained copies.
 */
export const RegistrationSelectionChips = ({
	chips,
	selectedPrefix,
	emptyLabel,
	placement
}: RegistrationSelectionChipsProps) => {
	const header = placement === 'header';

	if (chips.length === 0) {
		if (header) {
			return null;
		}

		return (
			<Typography
				data-cy="registration-footer-empty-selection"
				sx={{
					fontSize: 13,
					color: registrationMd3.outline,
					textAlign: 'center',
					lineHeight: 1.4
				}}
			>
				{emptyLabel}
			</Typography>
		);
	}

	const renderChip = (chip: RegistrationSelectionChip) => (
		<Chip
			key={chip.key}
			avatar={
				chip.icon ? (
					<Box
						component="span"
						sx={{
							position: 'relative',
							overflow: 'hidden',
							borderRadius: '50%',
							bgcolor:
								registrationSelectionChipColors.avatarContainer
						}}
					>
						<Box
							component="img"
							src={chip.icon}
							alt=""
							loading="lazy"
							decoding="async"
							sx={{
								width: '100%',
								height: '100%',
								objectFit: 'contain'
							}}
						/>
					</Box>
				) : undefined
			}
			icon={chip.iconNode}
			label={chip.label}
			onDelete={chip.onDelete}
			deleteIcon={<CloseRoundedIcon aria-label={chip.deleteAriaLabel} />}
			variant="outlined"
			// The full value stays available when the label has to be
			// ellipsised: as a tooltip and as the chip's accessible name.
			title={chip.label}
			aria-label={
				selectedPrefix ? `${selectedPrefix}: ${chip.label}` : chip.label
			}
			// MUI hides the × icon from assistive tech; the chip itself is
			// the control and removes the pick with Delete/Backspace.
			aria-description={chip.onDelete ? chip.deleteAriaLabel : undefined}
			aria-keyshortcuts={chip.onDelete ? 'Delete Backspace' : undefined}
			data-cy={`registration-chip-${chip.key}`}
			sx={{
				'maxWidth': '100%',
				'minWidth': chip.fixed ? 0 : header ? 0 : 96,
				'flexShrink': chip.fixed ? 0 : 1,
				'height': header ? '30px' : '38px',
				'borderRadius': '999px',
				'bgcolor': registrationSelectionChipColors.container,
				'color': registrationSelectionChipColors.label,
				'fontWeight': header ? 400 : 600,
				'fontSize': header ? 13 : 14,
				'borderColor': registrationSelectionChipColors.outline,
				'& .MuiChip-label': {
					color: registrationSelectionChipColors.label,
					overflow: 'hidden',
					textOverflow: 'ellipsis',
					whiteSpace: 'nowrap',
					// The postcode is always 5 digits: fixed-width figures stop
					// the chip resizing as the user types.
					fontVariantNumeric: chip.fixed ? 'tabular-nums' : 'normal',
					px: header ? 0.75 : 1.5
				},
				'& .MuiChip-avatar': {
					width: header ? 24 : 26,
					height: header ? 24 : 26,
					ml: header ? '3px' : undefined
				},
				'& .MuiChip-icon': {
					color: registrationSelectionChipColors.icon,
					ml: header ? 0.75 : 1,
					fontSize: header ? 16 : 20
				},
				'& .MuiChip-deleteIcon': {
					'color': registrationSelectionChipColors.icon,
					'&:hover': { color: registrationSelectionChipColors.label },
					'fontSize': header ? 16 : 20,
					'mr': header ? 0.75 : undefined
				}
			}}
		/>
	);

	if (header) {
		return (
			<Box
				data-cy="registration-header-chips"
				sx={{
					minHeight: 38,
					py: '4px',
					display: 'flex',
					alignItems: 'center',
					// Wrap rather than ellipsise or scroll (#2833): with topic,
					// postcode and consulting centre on a 390pt screen, a single
					// scrolling row cut two labels to "Allgemeine …" and hid
					// the third chip with its delete control. A second row
					// costs 34pt only on the steps that have three picks.
					flexWrap: 'wrap',
					gap: 0.75,
					minWidth: 0
				}}
			>
				{chips.map(renderChip)}
			</Box>
		);
	}

	return (
		<Box
			sx={{
				minWidth: 0,
				overflow: 'hidden',
				display: 'flex',
				justifyContent: 'center',
				alignItems: 'center',
				gap: 1,
				containerType: 'inline-size'
			}}
		>
			<Typography
				sx={{
					'fontSize': 13,
					'color': registrationMd3.onSurfaceVariant,
					'flexShrink': 0,
					'whiteSpace': 'nowrap',
					// With more than one pick the prefix would push the chips
					// onto an extra line in the ~430px bar column; it gives way
					// first. Every chip still announces it in its accessible name.
					'display': chips.length > 1 ? 'none' : undefined,
					'@container (max-width: 360px)': { display: 'none' }
				}}
			>
				{selectedPrefix}:
			</Typography>
			<Box
				data-cy="registration-footer-chips"
				sx={{
					minWidth: 0,
					maxWidth: '100%',
					display: 'flex',
					// Wrap before truncating: a chip is only ellipsised when it
					// alone is wider than the bar (title + aria keep the value).
					flexWrap: 'wrap',
					gap: 1,
					justifyContent: 'center'
				}}
			>
				{chips.map(renderChip)}
			</Box>
		</Box>
	);
};
