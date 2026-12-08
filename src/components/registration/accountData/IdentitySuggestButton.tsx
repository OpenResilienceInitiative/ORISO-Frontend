import * as React from 'react';
import { ReactNode } from 'react';
import { Box, Button } from '@mui/material';
import { keyframes } from '@mui/system';
import { registrationMd3 } from '../registrationDesign/registrationDesign';

/* A ring that leaves the button three times: "press here" (Frank,
   2026-12-08), after a press on the closed gate. */
const pulseRing = keyframes`
	0% { box-shadow: 0 0 0 0 color-mix(in srgb, ${registrationMd3.primary} 55%, transparent); transform: scale(1); }
	35% { transform: scale(1.06); }
	70% { box-shadow: 0 0 0 12px transparent; transform: scale(1); }
	100% { box-shadow: 0 0 0 0 transparent; transform: scale(1); }
`;

const suggestButtonSx = (filled: boolean, pulse: boolean) =>
	({
		'animation': pulse
			? `${pulseRing} 900ms cubic-bezier(0.22, 1, 0.36, 1) 3`
			: 'none',
		'@media (prefers-reduced-motion: reduce)': {
			animation: 'none'
		},
		'px': 1,
		'py': 0.75,
		'fontSize': 13.5,
		'lineHeight': '20px',
		'minWidth': 0,
		'flex': '1 1 auto',
		'borderRadius': '8px',
		'textTransform': 'none',
		'color': filled ? registrationMd3.onPrimary : registrationMd3.onSurface,
		'borderColor': registrationMd3.outlineVariant,
		'backgroundColor': filled ? registrationMd3.primary : undefined,
		'& .MuiButton-startIcon': {
			mr: 0.625
		},
		'& .registration-suggest-icon': {
			filter: filled ? 'brightness(0) invert(1)' : 'none',
			transition: 'filter 140ms ease'
		},
		'&:hover': filled
			? {
					backgroundColor: registrationMd3.primaryDark
				}
			: {
					'color': registrationMd3.onSecondary,
					'borderColor': registrationMd3.secondary,
					'backgroundColor': registrationMd3.secondary,
					'& .registration-suggest-icon': {
						filter: 'brightness(0) invert(1)'
					}
				},
		'&&:active, &&:active:hover': {
			'color': registrationMd3.onPrimary,
			'WebkitTextFillColor': registrationMd3.onPrimary,
			'borderColor': registrationMd3.primary,
			'backgroundColor': registrationMd3.primary,
			'& .MuiButton-startIcon, & .MuiButton-endIcon': {
				color: registrationMd3.onPrimary
			},
			'& .registration-suggest-icon': {
				filter: 'brightness(0) invert(1)'
			}
		},
		'&:focus-visible': {
			outline: `2px solid ${registrationMd3.focus}`,
			outlineOffset: 2
		}
	}) as const;

export interface IdentitySuggestButtonProps {
	/** One of the `registration-md3/icons/gen-*.svg` icons. */
	icon: string;
	label: ReactNode;
	onClick: () => void;
	filled?: boolean;
	/**
	 * Filled and pulsing: the way out the closed gate points at. Change the
	 * button's `key` to pulse again.
	 */
	pulse?: boolean;
}

/**
 * The small "suggest" button of the identity block (User-ID, password,
 * avatar, all three). Shared by the registration and the call entry, so the
 * person meets the same three buttons and icons wherever they choose who
 * they are (Frank, 2026-10-15).
 */
export const IdentitySuggestButton = ({
	icon,
	label,
	onClick,
	filled = false,
	pulse = false
}: IdentitySuggestButtonProps) => (
	<Button
		variant={filled || pulse ? 'contained' : 'outlined'}
		data-attention={pulse || undefined}
		onClick={onClick}
		startIcon={
			<Box
				component="img"
				className="registration-suggest-icon"
				src={icon}
				alt=""
				sx={{ width: 17, height: 17, flexShrink: 0 }}
			/>
		}
		sx={suggestButtonSx(filled || pulse, pulse)}
	>
		<Box
			component="span"
			sx={{
				overflow: 'hidden',
				textOverflow: 'ellipsis',
				whiteSpace: 'nowrap'
			}}
		>
			{label}
		</Box>
	</Button>
);
