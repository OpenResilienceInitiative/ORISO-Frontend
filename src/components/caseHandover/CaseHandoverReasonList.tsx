import * as React from 'react';
import { useEffect, useId, useState } from 'react';
import { ListItemButton, ListItemText, Radio, RadioGroup } from '@mui/material';
import { useTranslation } from 'react-i18next';
import type {
	CaseHandoverConsentValue,
	CaseHandoverReason
} from '../../api/apiCaseHandover';
import { ReactComponent as InformIcon } from '../../resources/img/icons/notification_bell.svg';
import { ReactComponent as SilentIcon } from '../../resources/img/icons/silent_400_24px.svg';
import { ReactComponent as SwitchOffIcon } from '../../resources/img/icons/switch_off_400_24px.svg';
import { ReactComponent as SwitchOnIcon } from '../../resources/img/icons/switch_on_400_24px.svg';
import {
	caseHandoverReasonConsentMode,
	caseHandoverReasonOptionLabel
} from './caseHandoverReasons';
import './caseHandoverReasonList.styles';

export interface CaseHandoverReasonListProps {
	reasons: CaseHandoverReason[];
	reasonCode: string;
	interactive: boolean;
	onReasonSelect: (code: string) => void;
}

// Same signs as the Admin panel's consent control, so both apps match.
const CONSENT_ICONS: Record<
	CaseHandoverConsentValue,
	React.FunctionComponent<React.SVGProps<SVGSVGElement>>
> = {
	OPT_IN: SwitchOnIcon,
	OPT_OUT: SwitchOffIcon,
	NONE: InformIcon,
	SILENT: SilentIcon
};

// Pointer events that would otherwise reach the row's <label> and its ripple.
const keepInMark = (event: React.SyntheticEvent) => event.stopPropagation();

/** Shared M3 reason rows for selection and the read-only explanation step. */
export const CaseHandoverReasonList = ({
	reasons,
	reasonCode,
	interactive,
	onReasonSelect
}: CaseHandoverReasonListProps) => {
	const { t: translate } = useTranslation();
	const id = useId();
	// Consent tip: mouse hover, keyboard focus on the row's radio, or a tap
	// that pins it. Escape dismisses it (WCAG 1.4.13).
	const [hoveredCode, setHoveredCode] = useState<string | null>(null);
	const [focusedCode, setFocusedCode] = useState<string | null>(null);
	const [pinnedCode, setPinnedCode] = useState<string | null>(null);
	const [dismissed, setDismissed] = useState(false);
	const openCode = dismissed
		? null
		: (hoveredCode ?? pinnedCode ?? focusedCode);
	// Moving on with the keyboard drops an earlier tap: the focused reason's
	// tip is the one that shows.
	const focusConsent = (code: string) => {
		setFocusedCode(code);
		setPinnedCode(null);
		// A pointer resting on another sign must not hide the focused one.
		setHoveredCode(null);
		setDismissed(false);
	};

	useEffect(() => {
		if (openCode === null) return;
		// Captured before anything inside the page sees it: while a tip is
		// open, Escape closes the tip only — not the full-screen reason step
		// or the search panel around the list (Shazia on #2708).
		const dismiss = (event: KeyboardEvent) => {
			if (event.key !== 'Escape') return;
			event.stopPropagation();
			setDismissed(true);
			setPinnedCode(null);
		};
		const unpin = (event: PointerEvent) => {
			const { target } = event;
			if (
				!(target instanceof Element) ||
				!target.closest('.caseHandoverReasonList__consent')
			)
				setPinnedCode(null);
		};
		document.addEventListener('keydown', dismiss, true);
		document.addEventListener('pointerdown', unpin);
		return () => {
			document.removeEventListener('keydown', dismiss, true);
			document.removeEventListener('pointerdown', unpin);
		};
	}, [openCode]);

	return (
		<RadioGroup
			className="caseHandoverReasonList"
			aria-label={translate('caseHandover.curtain.reason.title')}
			value={reasonCode}
			onChange={
				interactive ? (_, code) => onReasonSelect(code) : undefined
			}
			onKeyDown={
				interactive
					? (event) => {
							const digit = Number.parseInt(event.key, 10);
							if (
								!Number.isNaN(digit) &&
								digit >= 1 &&
								digit <= reasons.length
							) {
								event.preventDefault();
								onReasonSelect(reasons[digit - 1].code);
							}
						}
					: undefined
			}
		>
			{reasons.map((reason, index) => {
				const selected = reasonCode === reason.code;
				const consent = caseHandoverReasonConsentMode(reason);
				const ConsentIcon = CONSENT_ICONS[consent];
				const tipId = `${id}-${index}-consent`;
				const open = openCode === reason.code;
				const label = caseHandoverReasonOptionLabel(translate, reason);
				const tipText = translate(
					`caseHandover.policy.consentMark.${consent}.text`
				);
				return (
					<ListItemButton
						key={reason.code}
						component="label"
						role="presentation"
						tabIndex={-1}
						selected={selected}
						className="caseHandoverReasonList__option"
					>
						<Radio
							value={reason.code}
							disabled={!interactive}
							onFocusVisible={() => focusConsent(reason.code)}
							onBlur={() =>
								setFocusedCode((current) =>
									current === reason.code ? null : current
								)
							}
							inputProps={{
								'aria-label': label,
								'aria-checked': selected,
								// Screen readers hear the consent mode with the reason.
								'aria-describedby': tipId
							}}
						/>
						<ListItemText
							primary={label}
							primaryTypographyProps={{ color: 'inherit' }}
						/>
						{/* Inside the row's <label>: a click on the mark or its tip never selects the reason. */}
						<span
							role="presentation"
							className="caseHandoverReasonList__consent"
							data-consent={consent}
							data-open={open ? 'true' : 'false'}
							onClick={(event) => {
								event.preventDefault();
								event.stopPropagation();
							}}
							onMouseDown={(event) => {
								// Focus stays where it was: the mark is no tab stop.
								event.preventDefault();
								keepInMark(event);
							}}
							onTouchStart={keepInMark}
							onPointerEnter={(event) => {
								if (event.pointerType !== 'mouse') return;
								setHoveredCode(reason.code);
								setDismissed(false);
							}}
							onPointerLeave={(event) => {
								if (event.pointerType !== 'mouse') return;
								setHoveredCode((current) =>
									current === reason.code ? null : current
								);
							}}
						>
							{/* Selectable rows: a pointer affordance only, the radio
							    carries the text. Read-only rows have disabled radios,
							    so the sign is the keyboard stop that names the mode. */}
							<button
								type="button"
								{...(interactive
									? { 'tabIndex': -1, 'aria-hidden': true }
									: {
											'aria-label': tipText,
											'aria-expanded': open,
											'aria-controls': tipId,
											'onFocus': () =>
												focusConsent(reason.code),
											'onBlur': () =>
												setFocusedCode((current) =>
													current === reason.code
														? null
														: current
												)
										})}
								className="caseHandoverReasonList__consentMark"
								data-cy="case-handover-consent-mark"
								onClick={(event) => {
									// Enter / Space (no pointer): open or close.
									if (event.detail === 0) {
										setPinnedCode(null);
										setDismissed(open);
										return;
									}
									setDismissed(false);
									setPinnedCode((current) =>
										current === reason.code
											? null
											: reason.code
									);
								}}
							>
								<ConsentIcon
									className="caseHandoverReasonList__consentIcon"
									aria-hidden="true"
									focusable="false"
								/>
								<span className="caseHandoverReasonList__consentShort">
									{translate(
										`caseHandover.policy.consentMark.${consent}.short`
									)}
								</span>
							</button>
							<span
								role="tooltip"
								id={tipId}
								className="caseHandoverReasonList__consentTip"
								data-cy="case-handover-consent-tip"
							>
								{tipText}
							</span>
						</span>
						<kbd className="caseHandoverReasonList__shortcut">
							{index + 1}
						</kbd>
					</ListItemButton>
				);
			})}
		</RadioGroup>
	);
};
