import * as React from 'react';
import {
	createContext,
	ReactNode,
	useContext,
	useEffect,
	useId,
	useRef,
	useState
} from 'react';
import clsx from 'clsx';
import { CircularProgress, Dialog, Slide, useMediaQuery } from '@mui/material';
import type { TransitionProps } from '@mui/material/transitions';
import FocusTrap from 'focus-trap-react';
import { appFocusTrapStack } from '../../utils/appFocusTrapStack';
import { CrossMarkIcon } from '../../resources/img/icons';
import { useFloatingSnackbarPresence } from '../m3Snackbar/M3Snackbar';
import { subscribeToTourEvent } from '../productTour/tourEvents';
import { PRACTICE_TOUR_EVENTS } from '../../practice/practiceTourEvents';
import './m3Dialog.styles.scss';
import { ReactComponent as CallHandsetIcon } from '../../resources/img/icons/call.svg';

export type M3DialogSeverity = 'info' | 'error';

export interface M3DialogAction {
	/** Already-translated label. */
	label: string;
	onClick: () => void;
	/** Paints the label in the primary role. Exactly one action should set it. */
	primary?: boolean;
	disabled?: boolean;
	/** Something is under way: a small spinner before the label. */
	busy?: boolean;
	/** Overrides the generated `data-testid`. */
	testId?: string;
	/**
	 * A call decision (FE#2926): `hangup` = stop waiting, decline (the
	 * handset turned down); `answer` = knock again, join (the handset).
	 * Same fills as the call buttons; the label stays visible.
	 */
	call?: 'hangup' | 'answer';
}

export interface M3DialogHero {
	/** The person's avatar, at the size the caller wants (64px reads well). */
	media: ReactNode;
	/** Already translated, like the title. */
	label: ReactNode;
	detail?: ReactNode;
}

export interface M3DialogProps {
	'open'?: boolean;
	/** Centred headline. Already translated — this component never calls `t`. */
	'title': ReactNode;
	/**
	 * One sentence under the title saying what the dialog is FOR. Part of the
	 * house anatomy (icon → title → description), not decoration: a title names
	 * the thing, it does not say why the reader is here. Optional, because the
	 * short confirm dialogs' body IS that sentence.
	 */
	'description'?: ReactNode;
	/** 32px hero icon above the title. */
	'icon'?: ReactNode;
	/**
	 * A dialog about one person (Frank, 1 Dec 2026): their avatar, name and an
	 * optional detail such as their role, shown large above the title. The name
	 * joins the title in the dialog's accessible name. Use instead of `icon`.
	 */
	'hero'?: M3DialogHero;
	'children'?: ReactNode;
	/** Up to two actions, rendered right-aligned as M3 text buttons. */
	'actions'?: M3DialogAction[];
	/** Completion content above the actions, outside the scrolling body. */
	'footerContent'?: ReactNode;
	/** Custom action row, for a shared completion button with its own states. */
	'actionsContent'?: ReactNode;
	'onClose': () => void;
	/** Full-width divider between content and actions. Defaults to true. */
	'showDivider'?: boolean;
	/** Show the top-right close (✕) affordance. Defaults to true. */
	'closable'?: boolean;
	/**
	 * Accessible name of the ✕. Already translated — this component never calls
	 * `t`, so a caller inside the app should pass `t('app.close')`. The English
	 * default only covers callers with no translation context (Storybook).
	 */
	'closeLabel'?: string;
	/**
	 * Controls outside the dialog that must stay reachable by keyboard and
	 * screen reader while it is open, for example the permanent practice-mode
	 * banner. The dialog and these controls then share one focus boundary and
	 * the page behind is not hidden from assistive technology.
	 */
	'reachableOutside'?: HTMLElement | null;
	/**
	 * `'error'` paints hero icon and primary action in the M3 error ROLE
	 * (`--m3-error`), which the generated Oriso scheme owns per tenant. Do not
	 * substitute a red picked by hand — the error box would then drift away
	 * from the scheme wherever a tenant's palette differs.
	 */
	'severity'?: M3DialogSeverity;
	/** Dialog width in px. Defaults to the M3 basic-dialog 560px. */
	'width'?: number;
	/**
	 * M3 full-screen dialog (phones): the sheet fills the viewport with no
	 * margin and no corner radius. Callers decide the breakpoint
	 * (`useResponsive().untilL` in the app); this component stays media-query
	 * free so Storybook can render both presentations side by side.
	 */
	'fullScreen'?: boolean;
	/**
	 * M3 modal bottom sheet (phones, Frank 2 Dec 2026): the sheet slides up
	 * from the bottom edge and stays anchored there, so it can be used with
	 * one thumb. A grab handle on top, the height follows the content up to
	 * 90% of the viewport (the body scrolls past that), closed by swiping
	 * down on the handle or title, by the ✕ or by the backdrop. Callers decide
	 * the breakpoint like `fullScreen` (the same `untilM`/`untilL` they used
	 * for it); on larger screens the same dialog stays the centred dialog.
	 * Wins over `fullScreen` when both are set.
	 */
	'bottomSheet'?: boolean;
	/** Keep the content mounted while closed, e.g. to keep its scroll and state. */
	'keepMounted'?: boolean;
	'className'?: string;
	'motion'?: 'bottom-sheet';
	/** DOM id of the dialog surface, for a trigger's `aria-controls`. */
	'id'?: string;
	'data-testid'?: string;
	/** Product-tour anchor on the dialog surface. */
	'data-tour-target'?: string;
}

/**
 * The product's standard M3 basic dialog — message box, error box and legal
 * sheet in one component.
 *
 * This is the Admin panel's `components/Modal` anatomy ported to the frontend
 * (Design-System M3_ORISO, node 60942-12062): a 28px surface-container-high
 * sheet, a 32px hero icon, a centred 24/32 headline, optional body-medium
 * supporting text, a full-width divider and right-aligned M3 text buttons —
 * neutral for the dismissing action, primary colour for the confirming one.
 * The Admin builds it on antd; the frontend has no antd, so the shell is MUI's
 * `Dialog` and the anatomy is carried by `m3Dialog.styles.scss`. Both sides
 * read the same `--m3-*` tokens, so the two dialogs stay one design.
 *
 * The body scrolls inside the sheet. That is the reason this exists as its own
 * component rather than as a variant of `OrisoDialog`: a published legal text
 * is far longer than a confirm sentence, and title, hero icon and actions have
 * to stay put while it is read. The scroll region carries `tabIndex={0}`
 * because WCAG 2.1.1 requires a keyboard-only user to be able to scroll it —
 * without the tab stop the rest of a legal text is unreachable without a mouse.
 */
/**
 * Where dialogs open. Absent: the page (MUI's default). The practice demo
 * phone (P0 Übungen) sets its screen, so a real dialog such as the device
 * check opens inside the phone instead of over the app. Such a dialog traps
 * no focus: the preview around the phone keeps its own controls reachable.
 */
export const M3DialogContainerContext = createContext<HTMLElement | null>(null);

/** The bottom sheet comes up from the bottom edge. */
const SlideUp = React.forwardRef(function SlideUp(
	props: TransitionProps & { children: React.ReactElement },
	ref: React.Ref<unknown>
) {
	return <Slide direction="up" ref={ref} {...props} />;
});

export const M3Dialog = ({
	open = true,
	title,
	description,
	icon,
	hero,
	children,
	actions = [],
	footerContent,
	actionsContent,
	onClose,
	showDivider = true,
	closable = true,
	closeLabel = 'Close',
	reachableOutside = null,
	severity = 'info',
	width = 560,
	'fullScreen': fullScreenProp = false,
	bottomSheet = false,
	keepMounted = false,
	className,
	motion,
	id,
	'data-testid': testId,
	'data-tour-target': tourTarget
}: M3DialogProps) => {
	const container = useContext(M3DialogContainerContext);
	const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
	const sheetMotion = motion === 'bottom-sheet';
	const fullScreen = fullScreenProp && !bottomSheet;
	const titleId = useId();
	const heroLabelId = useId();
	const descriptionId = useId();
	// A standing notice would sit above the dialog and swallow clicks on its buttons.
	useFloatingSnackbarPresence(open);
	const [paper, setPaper] = useState<HTMLElement | null>(null);
	const sharedScope =
		reachableOutside && paper ? [paper, reachableOutside] : null;
	const swipe = useSwipeToClose(bottomSheet && open, onClose);
	useEffect(() => {
		if (!open || !reachableOutside) return;
		// MUI hides every sibling of the dialog from assistive technology.
		// The outside controls stay readable, so undo that along their path.
		const reveal = () => {
			for (
				let node: HTMLElement | null = reachableOutside;
				node && node !== document.body;
				node = node.parentElement
			) {
				node.removeAttribute('aria-hidden');
			}
		};
		reveal();
		const observer = new MutationObserver(reveal);
		observer.observe(document.body, {
			attributes: true,
			attributeFilter: ['aria-hidden'],
			subtree: true
		});
		return () => observer.disconnect();
	}, [open, reachableOutside]);

	useEffect(() => {
		if (
			!open ||
			!reachableOutside?.hasAttribute('data-practice-controls')
		) {
			return undefined;
		}
		return subscribeToTourEvent(PRACTICE_TOUR_EVENTS.stepSkipped, onClose);
	}, [open, onClose, reachableOutside]);

	return (
		<Dialog
			open={open}
			container={container ?? undefined}
			disableScrollLock={Boolean(container)}
			// Inside a host (the practice phone) the surrounding preview owns
			// the focus scope: its pause, scene and close controls stay usable.
			disableEnforceFocus={
				Boolean(reachableOutside) || Boolean(container)
			}
			onClose={onClose}
			aria-labelledby={hero ? `${heroLabelId} ${titleId}` : titleId}
			aria-describedby={description ? descriptionId : undefined}
			maxWidth={false}
			fullScreen={fullScreen}
			keepMounted={keepMounted}
			transitionDuration={
				sheetMotion || bottomSheet
					? reducedMotion
						? 0
						: { enter: 220, exit: 160 }
					: undefined
			}
			// The sheet comes up from the bottom edge, as on iOS and Android.
			TransitionComponent={bottomSheet ? SlideUp : undefined}
			className={clsx(
				'm3Dialog',
				severity === 'error' && 'm3Dialog--error',
				fullScreen && 'm3Dialog--fullScreen',
				bottomSheet && 'm3Dialog--bottomSheet',
				className
			)}
			/* `PaperProps` / `BackdropProps`, not `slotProps`: this is MUI v5,
			   where `slotProps.paper` is not yet wired on `Dialog`. */
			BackdropProps={{ className: 'm3Dialog__backdrop' }}
			PaperProps={{
				'ref': setPaper,
				'tabIndex': reachableOutside ? -1 : undefined,
				'id': id,
				'className': clsx(
					'm3Dialog__surface',
					sheetMotion && 'm3Dialog__surface--bottom-sheet',
					sheetMotion && open && 'm3Dialog__surface--open',
					swipe.offset > 0 && 'm3Dialog__surface--dragging'
				),
				'style':
					fullScreen || bottomSheet
						? swipe.style
						: { maxWidth: `${width}px` },
				'data-testid': testId,
				'data-tour-target': tourTarget
			}}
		>
			{sharedScope && (
				<FocusTrap
					active={open}
					containerElements={sharedScope}
					focusTrapOptions={{
						trapStack: appFocusTrapStack,
						allowOutsideClick: true,
						escapeDeactivates: false,
						fallbackFocus: () => paper as HTMLElement
					}}
				/>
			)}

			{closable && (
				<button
					type="button"
					className="m3Dialog__close"
					onClick={onClose}
					data-testid="m3-dialog-close"
					aria-label={closeLabel}
				>
					<CrossMarkIcon />
				</button>
			)}

			{bottomSheet && (
				<div
					className="m3Dialog__handle"
					aria-hidden="true"
					data-testid="m3-dialog-handle"
					data-dragging={swipe.offset > 0 || undefined}
					{...swipe.handlers}
				>
					<span className="m3Dialog__handleBar" />
				</div>
			)}

			<div
				className="m3Dialog__titleBlock"
				{...(bottomSheet ? swipe.handlers : {})}
			>
				{hero && (
					<div className="m3Dialog__hero">
						<span className="m3Dialog__heroMedia">
							{hero.media}
						</span>
						<span className="m3Dialog__heroLabel" id={heroLabelId}>
							{hero.label}
						</span>
						{hero.detail && (
							<span className="m3Dialog__heroDetail">
								{hero.detail}
							</span>
						)}
					</div>
				)}
				{icon && (
					<span className="m3Dialog__heroIcon" aria-hidden="true">
						{icon}
					</span>
				)}
				<h2 className="m3Dialog__title" id={titleId}>
					{title}
				</h2>
				{description && (
					<p className="m3Dialog__description" id={descriptionId}>
						{description}
					</p>
				)}
			</div>

			{children && (
				/* The lint rule cannot see that this region scrolls, so the
				   non-interactive tab stop is disabled here and nowhere else. */
				/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */
				<div className="m3Dialog__body" tabIndex={0}>
					{children}
				</div>
			)}

			{(actions.length > 0 ||
				footerContent != null ||
				actionsContent != null) && (
				<div className="m3Dialog__footer">
					{showDivider && (
						<div className="m3Dialog__divider" aria-hidden="true" />
					)}
					{footerContent}
					<div className="m3Dialog__actions">
						{actionsContent ??
							actions.map((action) => (
								<button
									key={action.label}
									type="button"
									className={clsx(
										'm3Dialog__action',
										action.primary &&
											'm3Dialog__action--primary',
										action.call &&
											`m3Dialog__action--${action.call}`
									)}
									disabled={action.disabled}
									onClick={action.onClick}
									aria-busy={action.busy || undefined}
									data-testid={action.testId}
								>
									{action.busy && (
										<CircularProgress
											size={14}
											thickness={5}
											color="inherit"
											aria-hidden
										/>
									)}
									{action.call && !action.busy && (
										<CallHandsetIcon
											aria-hidden="true"
											focusable="false"
											className="m3Dialog__actionHandset"
										/>
									)}
									{action.label}
								</button>
							))}
					</div>
				</div>
			)}
		</Dialog>
	);
};

/** Past this distance, or faster than this speed, a downward swipe closes. */
const SWIPE_CLOSE_DISTANCE = 96;
const SWIPE_CLOSE_SPEED = 0.5; // px per ms

/**
 * Swipe down to close a bottom sheet. Pointer events on the handle and the
 * title only, never on the scrolling body, so reading a long list does not
 * close the sheet. The sheet follows the finger and snaps back on a short
 * drag. Keyboard and screen reader users close with the ✕ or Escape.
 */
const useSwipeToClose = (active: boolean, onClose: () => void) => {
	const start = useRef<{ y: number; time: number; id: number } | null>(null);
	const [dragged, setOffset] = useState(0);
	// A sheet that closes mid-drag opens again at rest.
	const offset = active ? dragged : 0;

	const end = (
		event: React.PointerEvent<HTMLElement>,
		cancelled: boolean
	) => {
		const from = start.current;
		if (!from || from.id !== event.pointerId) return;
		start.current = null;
		const distance = Math.max(0, event.clientY - from.y);
		const speed = distance / Math.max(1, event.timeStamp - from.time);
		setOffset(0);
		if (
			!cancelled &&
			(distance > SWIPE_CLOSE_DISTANCE ||
				(distance > 24 && speed > SWIPE_CLOSE_SPEED))
		) {
			onClose();
		}
	};

	return {
		offset,
		style:
			offset > 0
				? { transform: `translateY(${offset}px)`, transition: 'none' }
				: undefined,
		handlers: {
			onPointerDown: (event: React.PointerEvent<HTMLElement>) => {
				if (!active || event.button !== 0) return;
				start.current = {
					y: event.clientY,
					time: event.timeStamp,
					id: event.pointerId
				};
				event.currentTarget.setPointerCapture?.(event.pointerId);
			},
			onPointerMove: (event: React.PointerEvent<HTMLElement>) => {
				const from = start.current;
				if (!from || from.id !== event.pointerId) return;
				setOffset(Math.max(0, event.clientY - from.y));
			},
			onPointerUp: (event: React.PointerEvent<HTMLElement>) =>
				end(event, false),
			onPointerCancel: (event: React.PointerEvent<HTMLElement>) =>
				end(event, true)
		}
	};
};

export default M3Dialog;
