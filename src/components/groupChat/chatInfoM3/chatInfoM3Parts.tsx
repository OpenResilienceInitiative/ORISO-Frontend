/**
 * The building blocks of the M3 "Chat-Info" (#1499 item 2): type scale,
 * section cards, list rows and the outlined action. Shared with the
 * calendar's "Termin-Info" (FE#2597 *34), which Frank wants to look like
 * the chat settings.
 */
import * as React from 'react';
import {
	Box,
	ListItem,
	ListItemIcon,
	ListItemText,
	Typography
} from '@mui/material';
import type { SxProps, Theme } from '@mui/material';

// M3 type scale, spelled out once so every text in here uses the same steps.
export const type = {
	titleLarge: { fontSize: 22, lineHeight: '28px', fontWeight: 400 },
	headlineSmall: { fontSize: 24, lineHeight: '32px', fontWeight: 400 },
	titleMedium: { fontSize: 16, lineHeight: '24px', fontWeight: 500 },
	bodyLarge: { fontSize: 16, lineHeight: '24px', fontWeight: 400 },
	bodyMedium: { fontSize: 14, lineHeight: '20px', fontWeight: 400 },
	labelMedium: {
		fontSize: 12,
		lineHeight: '16px',
		fontWeight: 500,
		letterSpacing: '0.5px'
	}
} as const;

export const onSurface = 'var(--m3-on-surface)';
export const onSurfaceVariant = 'var(--m3-on-surface-variant)';

export const sectionCardSx: SxProps<Theme> = {
	bgcolor: 'var(--m3-surface-container-low)',
	borderRadius: '16px',
	py: 1,
	minWidth: 0
};

export const sectionHeadSx: SxProps<Theme> = {
	display: 'flex',
	alignItems: 'center',
	justifyContent: 'space-between',
	gap: 1,
	minHeight: 48,
	px: 2
};

export const listItemSx: SxProps<Theme> = {
	px: 2,
	minHeight: 56
};

export const outlinedActionSx: SxProps<Theme> = {
	borderRadius: '20px',
	borderColor: 'var(--m3-outline)',
	color: 'var(--oriso-primary-text, var(--m3-primary))',
	textTransform: 'none',
	fontSize: 14,
	lineHeight: '20px',
	fontWeight: 500,
	px: 2,
	minHeight: 40
};

export const SectionHeading = ({
	id,
	children,
	trailing
}: {
	id: string;
	children: React.ReactNode;
	trailing?: React.ReactNode;
}) => (
	<Box sx={sectionHeadSx}>
		<Typography
			id={id}
			component="h3"
			sx={{ ...type.titleMedium, color: onSurface, m: 0 }}
		>
			{children}
		</Typography>
		{trailing}
	</Box>
);

/** One fact with its icon: a small label over the value. */
export const InfoFactRow = ({
	'icon': Icon,
	label,
	value,
	'data-cy': dataCy
}: {
	'icon': React.ElementType;
	'label': string;
	'value': React.ReactNode;
	'data-cy'?: string;
}) => (
	<ListItem sx={{ ...listItemSx, alignItems: 'flex-start' }} data-cy={dataCy}>
		<ListItemIcon sx={{ minWidth: 40, mt: 1, color: onSurfaceVariant }}>
			<Icon aria-hidden="true" />
		</ListItemIcon>
		<ListItemText
			primary={label}
			secondary={value || '–'}
			primaryTypographyProps={{
				sx: { ...type.labelMedium, color: onSurfaceVariant }
			}}
			secondaryTypographyProps={{
				sx: {
					...type.bodyLarge,
					color: onSurface,
					overflowWrap: 'anywhere',
					whiteSpace: 'pre-line'
				}
			}}
			sx={{ my: 0.75 }}
		/>
	</ListItem>
);
