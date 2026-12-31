import * as React from 'react';
import { Box, Button, IconButton } from '@mui/material';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import { ResizeObserver as PolyfillResizeObserver } from '@juggle/resize-observer';
import {
	registrationMd3,
	registrationMotion
} from '../registration/registrationDesign/registrationDesign';
import { useKeyboardInset } from '../../utils/useKeyboardInset';
import type { HandoverGateState } from '../app/registrationLoader/handoverGate';
import {
	HandoverGateButton,
	type HandoverGateButtonProps
} from '../app/registrationLoader/HandoverGateButton';
import { ClosingFocal } from '../transition/closing/closingFocal';
import { ClosingSwapResult } from '../transition/closing/playClosingAnimation';
import { useRegistrationCompletionContent } from '../registration/consentCompletion/RegistrationCompletionContext';

export interface RegistrationFooterAction {
	/** Already translated. This component never calls `t`. */
	label: string;
	/**
	 * With `closing`, a promise it returns keeps the screen covered until it
	 * settles (the group room saves the consent, then joins).
	 */
	onClick?: (event: React.MouseEvent<HTMLElement>) => ClosingSwapResult;
	/**
	 * Asked before the closing animation starts; `false` keeps the person where
	 * they are. Only meaningful together with `closing`.
	 */
	beforeEnter?: () => boolean;
	disabled?: boolean;
	busy?: boolean;
	gateState?: HandoverGateState;
	onClosedPress?: () => void;
	promptFor?: HandoverGateButtonProps['promptFor'];
	status?: string;
	/**
	 * Full label for the tooltip when the visible one is truncated. Defaults to
	 * `label`, which is what you want in every normal case.
	 */
	title?: string;
	/** Overrides the generated `data-testid`. */
	testId?: string;
	/** Product-tour anchor (`data-tour-target`) around the action; inert. */
	tourTarget?: string;
	/**
	 * A quiet alternative above the primary action, using only its label width.
	 */
	compact?: boolean;
	alternativeHint?: string;
	/**
	 * Render the exit as a round X with the label as its accessible name —
	 * on a phone the bar has no room for a second word beside a long way
	 * on (Frank, 2026-09-05: "make here just a round x button").
	 */
	round?: boolean;
	/**
	 * Where the person arrives after this action. Declared only by the way on
	 * that leaves the room for a chat or a call; the platform's closing
	 * animation then plays on the way (ORISO-Frontend#1737).
	 */
	closing?: ClosingFocal;
}

export interface RegistrationFooterProps {
	/**
	 * The way on. Omit it only when `children` already carries the whole
	 * navigation — the four-step flow hands in its own `RegistrationStepNav`
	 * and its own wide-layout primary, and a second primary beside them would
	 * be a second way on.
	 */
	primary?: RegistrationFooterAction;
	/** The way out. Omit it and the primary fills the bar. Needs `primary`. */
	secondary?: RegistrationFooterAction;
	/**
	 * Anything that is not the two actions — the back circle of the four-step
	 * flow, for instance. Rendered before them.
	 */
	children?: React.ReactNode;
	/**
	 * Let the bar rise into place the first time it is painted. The four-step
	 * flow does this so the bar arrives with the step rather than being there
	 * before it; the link entry has no step to arrive with, so it defaults off.
	 * A reader who asked for reduced motion gets no movement either way.
	 */
	animateIn?: boolean;
	/** Consent is above the action row, never squeezed into a button column. */
	consent?: React.ReactNode;
	/**
	 * The bar of a room that stands inside the app's chat card rather than on
	 * the stage: it sits in the flow at the card's bottom edge, as wide as the
	 * card, instead of being fixed to the window (#1219).
	 */
	contained?: boolean;
	/**
	 * Give `children` their own row above the primary, the way a written
	 * secondary gets one — for a room whose quiet actions are more than one
	 * button (the self-help group's calendar row, #1689).
	 */
	stacked?: boolean;
	inlineDesktop?: boolean;
}

/**
 * The bar that sits at the bottom of every registration-shaped screen.
 *
 * **Why this exists.** The bar was written inline in `Registration.tsx`
 * (fixed bottom-right, `100vw` / `60vw`, translucent blurred surface, hairline,
 * safe-area padding) and then written again for the link-entry screen. Two
 * copies of a positioning contract drift the moment one of them is touched —
 * and the second copy already drifted: it sat sticky inside the content column
 * and landed on the stage's legal links. `Registration.tsx` now hands its own
 * navigation in as `children` and this is the only bar left;
 * `registrationFooter.contract.test.tsx` is what proves the two were the same.
 *
 * **What it does not do: paint.** Colours, radius, padding and hover states come
 * from the theme's own `MuiButton` definition (`theme.jsx:139-203`), where
 * `outlined` fills red with white type on hover. A previous draft overrode
 * background and border back to grey but left that white text in place, so the
 * secondary label vanished under the cursor. This component sets layout only,
 * so that cannot happen again (Frank, 2026-09-04: "MUI ist unsere Hauptbasis").
 *
 * The primary reuses the handover's animated gate. A round exit stays beside
 * it; a written alternative has its own row so the primary retains the pane's
 * full width, including on small phones. Consent occupies a separate row above
 * navigation, and the spacer tracks the complete footer's measured height.
 */
export const RegistrationFooter = ({
	primary,
	secondary,
	children,
	animateIn = false,
	consent,
	contained = false,
	inlineDesktop = false,
	stacked = false
}: RegistrationFooterProps) => {
	/* The bar rides above the software keyboard instead of disappearing behind
	   it — see `useKeyboardInset`. Written as an inline style rather than into
	   `sx` below because it changes many times per second while the keyboard
	   animates, and a new emotion class per frame is a stylesheet insert per
	   frame. */
	const keyboardInset = useKeyboardInset();
	const stackedActions =
		stacked || Boolean(primary && secondary && !secondary.round);
	const inline = inlineDesktop && stackedActions;
	const locked =
		primary?.busy ||
		primary?.gateState === 'entering' ||
		primary?.gateState === 'waiting';
	const completion = useRegistrationCompletionContent();
	const footerRef = React.useRef<HTMLDivElement>(null);
	const [footerHeight, setFooterHeight] = React.useState(96);
	React.useLayoutEffect(() => {
		const footer = footerRef.current;
		if (!footer) return;
		const measure = () => {
			const height = footer.getBoundingClientRect().height;
			if (height > 0) setFooterHeight(Math.ceil(height));
		};
		measure();
		const RO = globalThis.ResizeObserver ?? PolyfillResizeObserver;
		const observer = new RO(measure);
		observer.observe(footer);
		return () => observer.disconnect();
	}, []);

	return (
		<>
			{/* Reserve the real height, including long/mobile consent wording. */}
			{!contained && (
				<Box
					aria-hidden
					sx={{ height: footerHeight, width: '100%', flexShrink: 0 }}
				/>
			)}
			<Box
				ref={footerRef}
				data-cy="registration-footer"
				data-keyboard-inset={keyboardInset || undefined}
				style={
					keyboardInset && !contained
						? { bottom: `${keyboardInset}px` }
						: undefined
				}
				sx={{
					...(animateIn ? footerEnterSx : {}),
					'position': 'fixed',
					'bottom': 0,
					'right': 0,
					/* Matches the stage split: full width below the breakpoint, the
				   content column above it, so the bar stops at the red panel
				   and never covers its legal links. */
					'width': { xs: '100vw', lg: '60vw' },
					'minHeight': { sm: '96px' },
					'backgroundColor': 'rgba(255, 255, 255, 0.94)',
					// Signed in: the personal scheme. Before sign-in: the
					// device scheme (SystemLoginAppearance, W2/W8).
					'html[data-oriso-personal-scheme="dark"] &, body[data-oriso-login-dark] &':
						{
							backgroundColor:
								registrationMd3.surfaceContainerLowest
						},
					'backdropFilter': 'blur(8px)',
					'borderTop': `1px solid ${registrationMd3.outlineVariant}`,
					'display': 'flex',
					'flexDirection': 'column',
					'alignItems': 'stretch',
					'pt': { xs: 1.5, sm: 0 },
					/* The safe area belongs to the bottom edge of the screen. Once
				   the bar has left that edge to sit on the keyboard, reserving
				   it would be padding against a notch that is no longer under
				   the bar. */
					'pb': keyboardInset
						? '12px'
						: {
								xs: 'calc(12px + env(safe-area-inset-bottom))',
								sm: 0
							},
					'px': { xs: 2, sm: 3, lg: 4 },
					/* Travel with the keyboard rather than jumping to meet it. A
				   reader who asked for less motion still gets the position,
				   just at once. */
					'transition': `bottom ${registrationMotion.standard} ${registrationMotion.easeOut}`,
					/* One block for every motion this bar has — the entrance above
				   and the keyboard travel here. Two `@media` keys in one `sx`
				   are one key: the later would silently replace the earlier,
				   and the entrance would keep animating for a reader who asked
				   it not to. */
					'@media (prefers-reduced-motion: reduce)': {
						animation: 'none',
						transition: 'none'
					},
					'zIndex': 65,
					...(contained ? containedSx : {})
				}}
			>
				{primary?.gateState ? (
					<Box sx={{ display: 'contents' }} inert={locked}>
						{consent ?? completion}
					</Box>
				) : (
					(consent ?? completion)
				)}
				<Box
					sx={{
						display: 'flex',
						alignItems: inline
							? { xs: 'stretch', lg: 'center' }
							: stackedActions
								? 'stretch'
								: 'center',
						flexDirection: inline
							? { xs: 'column', lg: 'row' }
							: stackedActions
								? 'column'
								: 'row',
						gap: 2,
						width: '100%',
						minWidth: 0,
						py: 1.5
					}}
				>
					{children}
					{primary && secondary && secondary.round && (
						<IconButton
							aria-label={secondary.label}
							title={secondary.title ?? secondary.label}
							onClick={secondary.onClick}
							disabled={secondary.disabled}
							data-testid={
								secondary.testId ??
								'registration-footer-secondary'
							}
							sx={{
								width: 56,
								height: 56,
								flexShrink: 0,
								border: `1.5px solid ${registrationMd3.outline}`,
								color: registrationMd3.onSurfaceVariant
							}}
						>
							<CloseRoundedIcon />
						</IconButton>
					)}
					{primary && secondary && !secondary.round && (
						<Box
							sx={
								secondary.alternativeHint
									? {
											display: 'flex',
											alignItems: 'center',
											flexWrap: 'wrap',
											color: registrationMd3.onSurfaceVariant,
											fontSize: 14
										}
									: { display: 'contents' }
							}
						>
							{secondary.alternativeHint && (
								<span>{secondary.alternativeHint}</span>
							)}
							<Button
								variant={
									secondary.compact ? 'text' : 'outlined'
								}
								onClick={secondary.onClick}
								disabled={locked || secondary.disabled}
								title={secondary.title ?? secondary.label}
								data-testid={
									secondary.testId ??
									'registration-footer-secondary'
								}
								sx={{
									...footerActionSx,
									...(secondary.compact
										? {
												flex: '0 0 auto',
												alignSelf: inline
													? {
															xs: 'flex-start',
															lg: 'center'
														}
													: 'flex-start',
												minHeight: 36,
												textTransform:
													secondary.alternativeHint
														? 'none'
														: undefined,
												whiteSpace:
													secondary.alternativeHint
														? 'normal'
														: undefined,
												px: 1.5
											}
										: {})
								}}
							>
								{secondary.label}
							</Button>
						</Box>
					)}
					{primary && (
						<Box
							sx={{ flex: '1 1 0', minWidth: 0 }}
							data-tour-target={primary.tourTarget}
						>
							<HandoverGateButton
								state={
									primary.busy
										? 'entering'
										: (primary.gateState ??
											(primary.disabled
												? 'preparing'
												: 'ready'))
								}
								promptFor={primary.promptFor}
								onClosedPress={primary.onClosedPress}
								disabled={primary.disabled}
								onEnter={primary.onClick}
								closing={primary.closing}
								beforeEnter={primary.beforeEnter}
								label={primary.label}
								status={primary.status ?? ''}
								indeterminate={primary.busy}
								title={primary.title ?? primary.label}
								testId={
									primary.testId ??
									'registration-footer-primary'
								}
							/>
						</Box>
					)}
				</Box>
			</Box>
		</>
	);
};

/**
 * Motion, not paint: the bar slides up from below its own edge and fades in,
 * once. Spread first so the layout declarations below still win if the two ever
 * name the same property.
 *
 * The reduced-motion answer is deliberately not here but in the one
 * `@media (prefers-reduced-motion: reduce)` block of the bar's own `sx`: two
 * blocks would be two keys of the same name in one object, and only the last
 * would survive.
 */
/**
 * In the chat card the bar is the card's last row: in the flow, as wide as the
 * card, and clear of the screen edge (the app's navigation sits below it on a
 * phone, so there is no safe area to pad against).
 */
const containedSx = {
	position: 'relative',
	bottom: 'auto',
	right: 'auto',
	width: '100%',
	flexShrink: 0,
	pb: { xs: '12px', sm: 0 },
	zIndex: 1
} as const;

const footerEnterSx = {
	'animation': `registrationFooterEnter ${registrationMotion.slow} ${registrationMotion.easeOut} both`,
	'@keyframes registrationFooterEnter': {
		'0%': { opacity: 0, transform: 'translateY(18px)' },
		'100%': { opacity: 1, transform: 'translateY(0)' }
	}
} as const;

/** Layout only — see the note above about not painting. */
const footerActionSx = {
	flex: '1 1 0',
	minWidth: 0,
	minHeight: 56,
	overflow: 'hidden',
	textOverflow: 'ellipsis',
	whiteSpace: 'nowrap',
	display: 'block'
} as const;
