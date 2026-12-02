import * as React from 'react';
import {
	ReactNode,
	useEffect,
	useId,
	useRef,
	useSyncExternalStore
} from 'react';
import { Alert, Box, Button, IconButton, Snackbar } from '@mui/material';
import type { SnackbarOrigin, SxProps, Theme } from '@mui/material';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import ErrorOutlineRoundedIcon from '@mui/icons-material/ErrorOutlineRounded';
import { COMPOSER_BOTTOM_CLEARANCE } from './composerClearance';

/**
 * The M3 snackbar roles, as the design system publishes them
 * (Design-System-M3_ORISO, node 53977-34279).
 *
 * They are the *inverse* roles on purpose: a snackbar is the one surface in
 * this app that deliberately does not belong to the page it sits on, so it
 * takes the inverse of the page's surface, text and primary. The `--m3-*`
 * custom properties are the runtime tenant palette (`utils/theme/orisoScheme`);
 * the literals are the values Figma reports for the light scheme and only
 * apply when no palette has been injected — the same shape
 * `orisoInputColors` uses.
 */
export const m3SnackbarColors = {
	surface: 'var(--m3-inverse-surface, #303031)',
	onSurface: 'var(--m3-inverse-on-surface, #f3f0f1)',
	action: 'var(--m3-inverse-primary, #ffb4aa)'
} as const;

/** M3 `body/medium` — the message. */
const messageTypography = {
	fontSize: 14,
	fontWeight: 400,
	lineHeight: '20px',
	letterSpacing: '0.25px'
} as const;

/** M3 `label/large` — the action. */
const actionTypography = {
	fontSize: 14,
	fontWeight: 500,
	lineHeight: '20px',
	letterSpacing: '0.1px'
} as const;

/**
 * M3 Elevation 3, the level the design system puts this surface on. Written
 * out rather than taken from `theme.shadows[3]`, because MUI's shadow ramp is
 * the Material 2 one and reads noticeably softer beside the rest of the M3
 * chrome.
 */
const elevation3 =
	'0 1px 3px 0 rgba(0, 0, 0, 0.30), 0 4px 8px 3px rgba(0, 0, 0, 0.15)';

/** M3 extra-small shape, the snackbar's corner radius. */
export const M3_SNACKBAR_SHAPE = '4px';

/** M3 hover state layer on the inverse surface (on-surface at 8 %). */
export const M3_SNACKBAR_HOVER_LAYER = 'rgba(255, 255, 255, 0.08)';

/** The focus ring every control on the snackbar surface draws. */
export const m3SnackbarFocusRing = (color: string, offset = 2) => ({
	outline: `2px solid ${color}`,
	outlineOffset: offset
});

/** The text action (M3 `label/large`), shared with surfaces in the snackbar role. */
export const m3SnackbarActionSx = {
	...actionTypography,
	'color': m3SnackbarColors.action,
	'textTransform': 'none',
	'minWidth': 0,
	'minHeight': 44,
	'px': 1,
	'py': 0.5,
	/* The label is one word, not a paragraph. Without this the flex row
	   squeezes it into a column of single letters as soon as the message
	   beside it needs the room — and a longer language needs it sooner than
	   German does. A label that will not fit belongs on its own line
	   (`actionOnOwnLine`), not broken apart. */
	'whiteSpace': 'nowrap',
	'flexShrink': 0,
	'&:hover': { backgroundColor: M3_SNACKBAR_HOVER_LAYER },
	'&:focus-visible': m3SnackbarFocusRing(m3SnackbarColors.action)
} as const;

/** M3 `body/medium`, the snackbar message. */
export const M3_SNACKBAR_MESSAGE_TYPOGRAPHY = messageTypography;

/** The widest the design system draws it. Below that it takes what it gets. */
export const M3_SNACKBAR_MAX_WIDTH = 344;

export interface M3SnackbarAction {
	/** Already translated. This component never calls `t`. */
	label: string;
	onClick?: (event: React.MouseEvent<HTMLElement>) => void;
	/** Overrides the generated `data-testid`. */
	testId?: string;
}

export interface M3SnackbarProps {
	/**
	 * The message. One line or two — the design system draws both from the same
	 * component and lets the content decide, so there is no `lines` prop to get
	 * wrong. A `ReactNode` because the live-chat privacy note carries a link
	 * inside the sentence.
	 */
	message: ReactNode;
	/**
	 * The optional single action, right of the message. Snackbars carry at most
	 * one — a second would make this a dialog.
	 */
	action?: M3SnackbarAction;
	/**
	 * Put the action on its own line, right-aligned, instead of beside the
	 * message. The design system calls this shape "longer action": a label that
	 * would squeeze the message into a column gets a row of its own.
	 */
	actionOnOwnLine?: boolean;
	/**
	 * The close affordance — the ✕ at the right edge. Passing a handler is what
	 * makes it appear; omit it and the snackbar has no ✕, which is the other
	 * half of every row in the design system sheet.
	 */
	onClose?: () => void;
	/** Accessible name of the ✕. Already translated. Required with `onClose`. */
	closeLabel?: string;
	/**
	 * `'floating'` (default) is the real snackbar: MUI's `Snackbar`, fixed over
	 * the page, bottom-centre unless `anchorOrigin` says otherwise.
	 *
	 * `'inline'` renders the same surface in the document flow, for the places
	 * where the note belongs at one exact spot in a form rather than over it —
	 * the live-chat account step puts it where the consent checkbox used to
	 * sit (ORISO-Frontend#1341, item 5). One surface definition, two placements,
	 * so the two can never drift apart.
	 */
	placement?: 'floating' | 'inline';
	/**
	 * `'error'` is the same dark surface with an error glyph in front of the
	 * message. The design system draws no error snackbar, and the literal
	 * error-container role is a loud magenta that belongs to no other surface
	 * here, so the difference is carried by the glyph and not by a red fill.
	 */
	tone?: 'neutral' | 'error';
	/** Floating only. Defaults to open — an unmounted snackbar is the closed one. */
	open?: boolean;
	/** Floating only. `null` (default) keeps it until it is dismissed. */
	autoHideDuration?: number | null;
	/** Floating only. Defaults to bottom-centre, the M3 resting place. */
	anchorOrigin?: SnackbarOrigin;
	/**
	 * `'alert'` (default) interrupts a screen reader — right for something that
	 * just happened. A note that is simply *present* when the screen opens is
	 * `'status'`, which waits its turn.
	 */
	role?: 'alert' | 'status';
	/** Layout only. Paint belongs to the roles above. */
	sx?: SxProps<Theme>;
	/**
	 * Floating only. Layout of the fixed container — for a screen that has its
	 * own chrome at the bottom edge (the phone navigation bar) and needs the
	 * snackbar to rest above it.
	 */
	containerSx?: SxProps<Theme>;
	/**
	 * Floating only. A standing notice steps aside while another floating snackbar or a dialog is
	 * open — M3 shows one at a time, and both would share the same spot — and returns when it closes.
	 */
	yieldToOthers?: boolean;
	testId?: string;
}

/* Open dialogs and floating snackbars that do not yield. */
const openSnackbars = new Set<string>();
const openSnackbarListeners = new Set<() => void>();
const notifyOpenSnackbars = () => openSnackbarListeners.forEach((l) => l());
const subscribeOpenSnackbars = (listener: () => void) => {
	openSnackbarListeners.add(listener);
	return () => {
		openSnackbarListeners.delete(listener);
	};
};
const anotherSnackbarOpen = () => openSnackbars.size > 0;

/**
 * Tells standing notices (`yieldToOthers`) that something else now occupies the
 * snackbar spot. Every floating snackbar calls it; the stacked host
 * (`M3SnackbarHost`) calls it while it holds anything, so the two systems can
 * never paint over each other. A dialog (`Overlay`, `M3Dialog`) calls it while it is open,
 * because a notice would rest above the dialog's buttons and take their clicks.
 */
export const useFloatingSnackbarPresence = (active: boolean) => {
	const id = useId();
	useEffect(() => {
		if (!active) return;
		openSnackbars.add(id);
		notifyOpenSnackbars();
		return () => {
			openSnackbars.delete(id);
			notifyOpenSnackbars();
		};
	}, [id, active]);
};

/**
 * Where a floating snackbar rests on a phone: above the bottom navigation bar
 * plus the home-indicator inset. A media query rather than the `md` key: MUI's
 * own `sm` rule would win over a plain value, and this theme puts `md` at
 * 600 px while the navigation bar stays until 900 px.
 */
export const M3_SNACKBAR_PHONE_QUERY = '(max-width: 899.98px)';
export const M3_SNACKBAR_PHONE_MEDIA = `@media ${M3_SNACKBAR_PHONE_QUERY}`;
export const M3_SNACKBAR_ABOVE_NAVIGATION_BOTTOM = `max(calc(88px + env(safe-area-inset-bottom, 0px)), ${COMPOSER_BOTTOM_CLEARANCE})`;

/** For surfaces that share the snackbar's role but not its anatomy (the join request). */
export const M3_SNACKBAR_ELEVATION = elevation3;

/**
 * The ORISO snackbar.
 *
 * **Why it exists.** There was none — every transient notice in this app was
 * either a dialog (too much) or nothing at all. The design system has had one
 * since M3 (node 53977-34279) and draws exactly ten shapes of it: one or two
 * lines, no action / an action beside the message / a longer action on its own
 * row, each with and without a close ✕. All ten are this component with
 * different props, and `M3Snackbar.stories.tsx` shows the ten side by side.
 *
 * **What it does not do: paint its own colours.** The dark surface is the M3
 * *inverse* role trio read from the runtime tenant palette, so a tenant that
 * seeds a different brand gets a snackbar in it without touching this file.
 *
 * **Structure comes from MUI** — `Snackbar` for the fixed placement and the
 * grow/fade transition, `Alert` for the message/action/close anatomy and its
 * live-region semantics. The icon is off (`icon={false}`) unless `tone="error"`
 * asks for it: M3 snackbars carry no severity glyph of their own.
 */
export const M3Snackbar = ({
	message,
	action,
	actionOnOwnLine = false,
	onClose,
	closeLabel,
	placement = 'floating',
	tone = 'neutral',
	open = true,
	autoHideDuration = null,
	anchorOrigin = { vertical: 'bottom', horizontal: 'center' },
	role = 'alert',
	sx,
	containerSx,
	yieldToOthers = false,
	testId = 'm3-snackbar'
}: M3SnackbarProps) => {
	useFloatingSnackbarPresence(
		placement === 'floating' && open && !yieldToOthers
	);
	const othersOpen = useSyncExternalStore(
		subscribeOpenSnackbars,
		anotherSnackbarOpen,
		() => false
	);
	const shown = open && !(yieldToOthers && othersOpen);
	const actionRef = useRef<HTMLButtonElement>(null);
	// The action of a yielding notice usually opens the dialog it then yields to. While the
	// notice is away its button is unmounted, so the dialog's focus restore has no target
	// on close and focus would fall to <body>. Remember it and hand focus back on return.
	const returnFocusToAction = useRef(false);
	useEffect(() => {
		if (!shown || !returnFocusToAction.current) return undefined;
		let frame = 0;
		const deadline = Date.now() + 1000;
		const restore = () => {
			const active = document.activeElement;
			const lost =
				!active || active === document.body || !active.isConnected;
			const insideDialog = !!active?.closest?.(
				'[role="dialog"], .MuiModal-root'
			);
			if (lost && actionRef.current) {
				returnFocusToAction.current = false;
				actionRef.current.focus();
				return;
			}
			if ((!lost && !insideDialog) || Date.now() > deadline) {
				// Somebody else already took focus (or the dialog stays): leave it alone.
				returnFocusToAction.current = false;
				return;
			}
			frame = requestAnimationFrame(restore);
		};
		frame = requestAnimationFrame(restore);
		return () => cancelAnimationFrame(frame);
	}, [shown]);
	const actionButton = action && (
		<Button
			ref={actionRef}
			variant="text"
			onClick={(event) => {
				if (yieldToOthers) returnFocusToAction.current = true;
				action.onClick?.(event);
			}}
			data-testid={action.testId ?? `${testId}-action`}
			sx={m3SnackbarActionSx}
		>
			{action.label}
		</Button>
	);

	const closeButton = onClose && (
		<IconButton
			aria-label={closeLabel}
			onClick={onClose}
			data-testid={`${testId}-close`}
			sx={{
				'color': m3SnackbarColors.onSurface,
				'p': 1,
				/* The theme paints every icon button white on hover, which is
				   invisible here — this surface is already dark. Give it the
				   state layer M3 asks for instead, and keep the glyph. */
				'&:hover': {
					color: m3SnackbarColors.onSurface,
					backgroundColor: M3_SNACKBAR_HOVER_LAYER
				},
				'&:focus-visible': m3SnackbarFocusRing(
					m3SnackbarColors.onSurface,
					-2
				)
			}}
		>
			<CloseRoundedIcon sx={{ fontSize: 20 }} />
		</IconButton>
	);

	/* An action on its own line is not an `Alert` action any more — MUI puts
	   that slot beside the message and it would never wrap. It goes under the
	   message instead, right-aligned, and only the ✕ stays in the action slot,
	   which is exactly the anatomy the design system draws. */
	const alertAction =
		actionOnOwnLine && action ? (
			closeButton || undefined
		) : action || onClose ? (
			<Box
				sx={{
					display: 'flex',
					alignItems: 'center',
					gap: 0.5,
					minWidth: 0,
					maxWidth: '100%'
				}}
			>
				{actionButton}
				{closeButton}
			</Box>
		) : undefined;

	const surface = (
		<Alert
			icon={
				tone === 'error' ? (
					<ErrorOutlineRoundedIcon
						aria-hidden="true"
						sx={{ fontSize: 20, color: m3SnackbarColors.action }}
					/>
				) : (
					false
				)
			}
			role={role}
			action={alertAction}
			data-testid={testId}
			sx={{
				'width': '100%',
				'maxWidth': M3_SNACKBAR_MAX_WIDTH,
				'boxSizing': 'border-box',
				'backgroundColor': m3SnackbarColors.surface,
				'color': m3SnackbarColors.onSurface,
				'borderRadius': M3_SNACKBAR_SHAPE,
				'boxShadow': elevation3,
				'alignItems': 'center',
				'flexWrap': 'wrap',
				'minWidth': 0,
				'px': 2,
				'py': 1,
				/* MUI reserves a right gutter for the action slot; with the ✕
				   already carrying its own padding that reads as a hole. */
				'& .MuiAlert-action': {
					alignItems: 'center',
					flexShrink: 1,
					minWidth: 0,
					maxWidth: '100%',
					ml: 'auto',
					mr: 0,
					pt: 0,
					pl: 1
				},
				'& .MuiAlert-message': {
					...messageTypography,
					py: '6px',
					minWidth: 0,
					flex: '1 1 160px',
					overflow: 'visible',
					overflowWrap: 'anywhere'
				},
				...sx
			}}
		>
			{message}
			{actionOnOwnLine && action && (
				<Box
					sx={{
						'display': 'flex',
						'justifyContent': 'flex-end',
						'mt': 0.5,
						'minWidth': 0,
						'maxWidth': '100%',
						/* On its own line the label may wrap between words: at a
						   large personal text size (200 %) a two-word label is
						   wider than the 344 px surface and would stick out. */
						'& > .MuiButton-root': {
							whiteSpace: 'normal',
							flexShrink: 1,
							maxWidth: '100%',
							textAlign: 'end'
						}
					}}
				>
					{actionButton}
				</Box>
			)}
		</Alert>
	);

	if (placement === 'inline') {
		return open ? surface : null;
	}

	return (
		<Snackbar
			open={shown}
			autoHideDuration={autoHideDuration}
			anchorOrigin={anchorOrigin}
			/* A click anywhere else on the page is not a dismissal. MUI's
			   default would treat it as one, so a note somebody has not read
			   yet would vanish the moment they touched the form behind it. */
			onClose={(_event, reason) => {
				if (reason === 'clickaway') {
					return;
				}
				onClose?.();
			}}
			sx={[
				{
					maxWidth: M3_SNACKBAR_MAX_WIDTH,
					width: 'calc(100% - 32px)',
					...(anchorOrigin.vertical === 'bottom' && {
						bottom: (theme: Theme) => ({
							xs: `max(${theme.spacing(1)}, ${COMPOSER_BOTTOM_CLEARANCE})`,
							sm: `max(${theme.spacing(3)}, ${COMPOSER_BOTTOM_CLEARANCE})`
						})
					})
				},
				...(Array.isArray(containerSx) ? containerSx : [containerSx])
			]}
		>
			{surface}
		</Snackbar>
	);
};
