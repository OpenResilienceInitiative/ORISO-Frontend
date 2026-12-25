/**
 * M3 segmented button: outlined pill, secondary-container fill when selected.
 * Shared by the display filter view picker and the #2712 delegation mode.
 */
export const segmentedSx = {
	'borderRadius': '999px',
	'border': '1px solid var(--m3-outline, #74777f)',
	'overflow': 'hidden',
	'& .MuiToggleButton-root': {
		'minHeight': 32,
		'px': '14px',
		'py': 0,
		'border': 0,
		'borderRadius': 0,
		'textTransform': 'none',
		'fontSize': 12,
		'fontWeight': 500,
		'lineHeight': '16px',
		'letterSpacing': '0.5px',
		'color': 'var(--m3-on-surface, #1b1b1c)',
		'& + .MuiToggleButton-root': {
			borderLeft: '1px solid var(--m3-outline, #74777f)'
		},
		'&.Mui-selected, &.Mui-selected:hover': {
			backgroundColor: 'var(--m3-secondary-container, #e4e2e2)',
			color: 'var(--m3-on-secondary-container, #1b1b1c)'
		},
		'&.Mui-focusVisible': {
			outline: '2px solid var(--m3-primary, #a5000a)',
			outlineOffset: '-2px'
		},
		'&.Mui-disabled': { opacity: 0.38 }
	}
} as const;
