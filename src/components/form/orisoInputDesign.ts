// #143: role colours read the runtime --m3-* tokens so tenant seeds reach the
// form fields; the literal fallbacks keep today's rendering when no palette is
// injected. Field-specific error ink takes precedence over the semantic error role.
export const orisoInputColors = {
	onSurface: 'var(--m3-on-surface, #1b1b1c)',
	onSurfaceVariant: 'var(--m3-on-surface-variant, #444748)',
	outline: 'var(--m3-outline, #747878)',
	// value-matched to --m3-outline on purpose: the fields use the darker
	// outline tone for both states, --m3-outline-variant is far lighter.
	outlineVariant: 'var(--m3-outline, #747878)',
	surface: 'var(--m3-surface, #fcf9f9)',
	surfaceContainerLowest: 'var(--m3-surface-container-lowest, #fcf9f9)',
	surfaceContainerLow: 'var(--m3-surface-container-low, #f7f4f4)',
	surfaceContainer: 'var(--m3-surface-container, #f1eeee)',
	surfaceContainerHigh: 'var(--m3-surface-container-high, #ebe8e8)',
	secondary: 'var(--m3-secondary, #4c555f)',
	onSecondary: 'var(--m3-on-secondary, #ffffff)',
	// Fill: the exact Träger colour. Never text or icon ink on a surface —
	// a light brand (yellow) falls far below 3:1 there.
	primary: 'var(--m3-primary, #a5000a)',
	// Ink: the legible brand tone for text and icons on surfaces (dark tone
	// on light, light tone on dark), engine-derived per scheme.
	primaryText: 'var(--oriso-primary-text, #a5000a)',
	onPrimary: 'var(--m3-on-primary, #ffffff)',
	primaryDark: 'var(--m3-primary-hover, #7e0008)',
	error: 'var(--oriso-input-error, var(--oriso-error-text, var(--m3-error, #b1005e)))',
	// Good news (e.g. "password is identical", W6): the scheme-aware success
	// role, so it never borrows the brand or error colour.
	success: 'var(--m3-success, #0a882f)',
	focus: 'var(--m3-primary, #a5000a)',
	// State layers stay rgba literals: these are single CSS-in-JS values,
	// so there is no second declaration to fall back to — an engine
	// without color-mix() would drop the style entirely (CodeRabbit
	// #848). The focus INDICATION itself is the themed border above.
	focusLayer: 'rgba(165, 0, 10, 0.08)',
	selectedLayer: 'rgba(165, 0, 10, 0.08)',
	hoverLayer: 'rgba(27, 27, 28, 0.04)'
} as const;

const orisoInputAutofill = 'var(--oriso-input-autofill, #e8f0fe)';

export const orisoTextFieldSx = {
	'&': {
		marginTop: '20px'
	},
	'& .MuiInputLabel-root': {
		color: orisoInputColors.onSurfaceVariant,
		fontSize: '16px',
		lineHeight: '24px',
		letterSpacing: '0.5px'
	},
	'& .MuiInputLabel-root.MuiInputLabel-shrink': {
		/* No background patch. MUI already cuts a notch into the outline for the
		   floating label; painting a fixed `surface` behind it as well only
		   works while the field sits on a `surface`-coloured page. Inside the
		   grey M3 dialog it showed as a white box around every label
		   (Frank, 2026-09-04). Transparent lets the notch do its job on any
		   surface. */
		backgroundColor: 'transparent',
		color: orisoInputColors.onSurfaceVariant,
		fontSize: '12px',
		lineHeight: '16px',
		letterSpacing: '0.4px',
		padding: '0 4px',
		transform: 'translate(12px, -7px) scale(1)'
	},
	'& .MuiInputLabel-root.Mui-focused': {
		color: orisoInputColors.focus
	},
	'& .MuiInputLabel-root.Mui-error': {
		color: orisoInputColors.error
	},
	'& .MuiOutlinedInput-root': {
		'borderRadius': '4px',
		'backgroundColor': orisoInputColors.surfaceContainerLowest,
		'color': orisoInputColors.onSurface,
		'fontSize': '16px',
		'lineHeight': '24px',
		'letterSpacing': '0.5px',
		'minHeight': '56px',
		'transition':
			'border-color 160ms ease, box-shadow 160ms ease, background-color 160ms ease',
		'& fieldset': {
			borderColor: orisoInputColors.outlineVariant
		},
		'&:hover fieldset': {
			borderColor: orisoInputColors.outline
		},
		'&.Mui-focused': {
			boxShadow: 'none'
		},
		'&.Mui-focused fieldset': {
			borderColor: orisoInputColors.focus,
			borderWidth: 3
		},
		'&.Mui-error fieldset': {
			borderColor: orisoInputColors.error,
			borderWidth: 3
		},
		'&.Mui-disabled': {
			backgroundColor: orisoInputColors.surfaceContainerLow,
			color: orisoInputColors.onSurfaceVariant
		},
		'&.Mui-disabled fieldset': {
			borderColor: orisoInputColors.outlineVariant
		},
		'&:has(input:-webkit-autofill)': {
			backgroundColor: orisoInputAutofill
		}
	},
	'& .MuiInputBase-input': {
		'height': '24px',
		'paddingTop': '16px',
		'paddingBottom': '16px',
		'paddingLeft': '16px',
		'&:-webkit-autofill': {
			WebkitBoxShadow: `0 0 0 100px ${orisoInputAutofill} inset`,
			WebkitTextFillColor: orisoInputColors.onSurface,
			caretColor: orisoInputColors.onSurface,
			transition: 'background-color 9999s ease-out 0s'
		},
		'&::placeholder': {
			color: orisoInputColors.onSurfaceVariant,
			opacity: 1
		}
	},
	'& .MuiInputAdornment-root': {
		color: orisoInputColors.onSurfaceVariant
	},
	'& .MuiInputAdornment-positionStart': {
		marginLeft: '0',
		marginRight: '8px'
	},
	'& .MuiInputAdornment-positionEnd': {
		marginLeft: '8px',
		marginRight: '8px'
	},
	'& .MuiFormHelperText-root': {
		marginLeft: '16px',
		marginTop: '4px',
		fontSize: '12px',
		lineHeight: '16px',
		letterSpacing: '0.4px',
		color: orisoInputColors.onSurfaceVariant
	},
	'& .MuiFormHelperText-root.Mui-error': {
		color: `${orisoInputColors.error} !important`
	}
} as const;

export const orisoSelectSx = {
	'mt': '20px',
	'& .MuiInputLabel-root': {
		color: orisoInputColors.onSurfaceVariant,
		fontSize: '16px',
		lineHeight: '24px',
		letterSpacing: '0.5px'
	},
	'& .MuiInputLabel-root.MuiInputLabel-shrink': {
		/* No background patch. MUI already cuts a notch into the outline for the
		   floating label; painting a fixed `surface` behind it as well only
		   works while the field sits on a `surface`-coloured page. Inside the
		   grey M3 dialog it showed as a white box around every label
		   (Frank, 2026-09-04). Transparent lets the notch do its job on any
		   surface. */
		backgroundColor: 'transparent',
		color: orisoInputColors.onSurfaceVariant,
		fontSize: '12px',
		lineHeight: '16px',
		letterSpacing: '0.4px',
		padding: '0 4px',
		transform: 'translate(12px, -7px) scale(1)'
	},
	'& .MuiInputLabel-root.Mui-focused': {
		color: orisoInputColors.focus
	},
	'& .MuiInputLabel-root.Mui-error': {
		color: orisoInputColors.error
	},
	'& .MuiOutlinedInput-root': {
		'minHeight': '56px',
		'borderRadius': '4px',
		'backgroundColor': orisoInputColors.surfaceContainerLowest,
		'fontSize': '16px',
		'lineHeight': '24px',
		'letterSpacing': '0.5px',
		'color': orisoInputColors.onSurface,
		'& fieldset': {
			borderColor: orisoInputColors.outlineVariant
		},
		'&:hover fieldset': {
			borderColor: orisoInputColors.outline
		},
		'&.Mui-focused fieldset': {
			borderColor: orisoInputColors.focus,
			borderWidth: 3
		},
		'&.Mui-error fieldset': {
			borderColor: orisoInputColors.error,
			borderWidth: 3
		},
		'&.Mui-disabled': {
			backgroundColor: orisoInputColors.surfaceContainerLow,
			color: orisoInputColors.onSurfaceVariant
		}
	},
	'& .MuiSelect-select': {
		minHeight: '24px',
		padding: '16px',
		display: 'flex',
		alignItems: 'center'
	},
	'& .MuiSelect-icon': {
		color: orisoInputColors.onSurfaceVariant
	},
	'& .orisoMultiSelectValue': {
		display: 'flex',
		flexWrap: 'wrap',
		gap: '6px'
	},
	'& .MuiFormHelperText-root': {
		marginLeft: '16px',
		marginTop: '4px',
		fontSize: '12px',
		lineHeight: '16px',
		letterSpacing: '0.4px',
		color: orisoInputColors.onSurfaceVariant
	},
	'& .MuiFormHelperText-root.Mui-error': {
		color: `${orisoInputColors.error} !important`
	}
} as const;

/** Label above the field (`OrisoSelect labelAbove`): M3 body-medium, full width, wraps. */
export const orisoSelectLabelAboveSx = {
	'mb': '8px',
	'color': orisoInputColors.onSurface,
	'fontSize': '15px',
	'fontWeight': 600,
	'lineHeight': '21px',
	'&.Mui-focused': { color: orisoInputColors.onSurface },
	'&.Mui-error': { color: orisoInputColors.error }
};

export const orisoSelectMenuProps = {
	// While the menu fades out its backdrop swallows the next click, e.g. on "Weiter".
	transitionDuration: { exit: 0 },
	sx: {
		zIndex: 10001
	},
	PaperProps: {
		sx: {
			'mt': '8px',
			'borderRadius': '8px',
			'border': `1px solid ${orisoInputColors.outlineVariant}`,
			'backgroundColor': orisoInputColors.surface,
			'boxShadow':
				'0 12px 24px rgba(27, 27, 28, 0.14), 0 2px 6px rgba(27, 27, 28, 0.08)',
			'& .MuiMenuItem-root': {
				minHeight: '48px',
				fontSize: '16px',
				lineHeight: '24px',
				letterSpacing: '0.5px',
				color: orisoInputColors.onSurface
			},
			'& .MuiMenuItem-root.Mui-selected': {
				backgroundColor: orisoInputColors.selectedLayer,
				color: orisoInputColors.primaryText
			},
			// MUI adds a stronger tint to the keyboard-focused selection.
			'& .MuiMenuItem-root.Mui-selected.Mui-focusVisible': {
				color: orisoInputColors.onSurface
			},
			'& .MuiMenuItem-root.Mui-selected:hover, & .MuiMenuItem-root:hover':
				{
					backgroundColor: orisoInputColors.hoverLayer
				}
		}
	}
} as const;

/**
 * W6: a field whose value is confirmed (repeat password matches). Frame and
 * helper text carry the success role, also while focused, so the positive
 * message does not read as an error in a red brand.
 */
export const orisoSuccessFieldSx = {
	'& .MuiOutlinedInput-root fieldset, & .MuiOutlinedInput-root:hover fieldset, & .MuiOutlinedInput-root.Mui-focused fieldset':
		{
			borderColor: orisoInputColors.success
		},
	'& .MuiFormHelperText-root': {
		color: `${orisoInputColors.success} !important`
	}
} as const;
