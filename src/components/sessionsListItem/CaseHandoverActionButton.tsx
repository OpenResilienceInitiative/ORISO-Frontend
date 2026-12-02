import * as React from 'react';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import clsx from 'clsx';
import { MenuBackdrop } from '../chatMenuDropdown/MenuBackdrop';
import { handleMenuKeyDown } from '../chatMenuDropdown/ChatMenuDropdown';
import {
	CARD_MENU_BACKDROP_LAYER,
	CARD_MENU_LAYER
} from '../chatMenuDropdown/menuLayers';
import { useChatMenuPosition } from '../chatMenuDropdown/useChatMenuPosition';
import { SplitButton, SplitButtonVariant } from '../splitButton/SplitButton';
import './sessionsListItem.styles';

/**
 * Case-handover split button on a session card, built on the `SplitButton`
 * atom (40px compact size). Figma: "CARX — Teamberatung Case Handover",
 * Section 05 states board (node 4028-7250).
 *
 * Two modes:
 * - Default: outlined "Request access" (status pills for awaiting, granted,
 *   denied); the chevron opens a menu with "Select multiple conversations".
 * - Batch (FE#1725): the main segment is the shared M3 checkbox "Select"
 *   — outlined while unselected, filled primary once selected. Granted or
 *   pending cases show their status pill and cannot be selected. FE#2040:
 *   no chevron in this mode — selecting a case loads the reason step into
 *   the right pane, which also offers "Clear selection" — so the select
 *   button keeps the whole row and its label stays readable.
 *
 * The open (active) case is marked by the card, never by this button.
 */

/** Menu width; applied inline by `useChatMenuPosition`. */
const HANDOVER_MENU_WIDTH = 236;

export type CaseHandoverActionState =
	| 'requestAccess'
	| 'awaitingApproval'
	| 'accessGranted'
	| 'accessDenied';

export interface CaseHandoverActionLabels {
	requestAccess: string;
	awaitingApproval: string;
	/** Shorter pending label for the selection list, where Mail and Audio leave little room. */
	awaitingApprovalShort?: string;
	accessGranted: string;
	accessDenied: string;
	selectCase: string;
	menuLabel: string;
	selectMultipleTitle: string;
	selectMultipleDescription: string;
}

/** One option of the select button's menu in batch mode. */
export interface CaseHandoverMenuItem {
	key: string;
	title: string;
	description?: string;
	onSelect: () => void;
}

interface CaseHandoverActionButtonProps {
	labels: CaseHandoverActionLabels;
	state: CaseHandoverActionState;
	batchMode?: boolean;
	/** Batch mode: this card is part of the current selection. */
	selected?: boolean;
	/** Batch mode: the checkbox is inert (e.g. while the status loads). */
	disabled?: boolean;
	/** id of the element naming the case (checkbox description). */
	describedBy?: string;
	/**
	 * The card the button sits in; the menu opens beside it, never on top.
	 * Without it the menu only avoids the chevron.
	 */
	surfaceRef?: React.RefObject<HTMLElement | null>;
	onRequestAccess?: () => void;
	/** Product-tour anchor on the split button (first card only). */
	tourTarget?: string;
	onToggleSelect?: () => void;
	onSelectMultiple?: () => void;
	/**
	 * `compact` (40px) beside Mail/Video; `xsmall` (32px, full width) in the
	 * card's row below its text, the same row and size as an appointment.
	 */
	size?: 'compact' | 'xsmall';
	/**
	 * Batch mode (Frank, 2 Dec 2026): the select button's chevron menu, e.g.
	 * "Alle Fälle von <Berater:in> auswählen". Without items there is no chevron.
	 */
	batchMenuItems?: CaseHandoverMenuItem[];
	/**
	 * Batch mode, pending or granted (ADR-024): the grey status button's menu,
	 * e.g. "Anfrage zurückziehen" or "Fall öffnen".
	 */
	statusMenuItems?: CaseHandoverMenuItem[];
}

const IconCheckSmall = () => (
	<svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
		<path
			d="M9.55 18L3.85 12.3L5.275 10.875L9.55 15.15L18.725 5.975L20.15 7.4L9.55 18Z"
			fill="currentColor"
		/>
	</svg>
);

const IconClockSmall = () => (
	<svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
		<path
			d="M15.3 16.7L16.7 15.3L13 11.6V7H11V12.4L15.3 16.7ZM12 22C10.6167 22 9.31667 21.7375 8.1 21.2125C6.88333 20.6875 5.825 19.975 4.925 19.075C4.025 18.175 3.3125 17.1167 2.7875 15.9C2.2625 14.6833 2 13.3833 2 12C2 10.6167 2.2625 9.31667 2.7875 8.1C3.3125 6.88333 4.025 5.825 4.925 4.925C5.825 4.025 6.88333 3.3125 8.1 2.7875C9.31667 2.2625 10.6167 2 12 2C13.3833 2 14.6833 2.2625 15.9 2.7875C17.1167 3.3125 18.175 4.025 19.075 4.925C19.975 5.825 20.6875 6.88333 21.2125 8.1C21.7375 9.31667 22 10.6167 22 12C22 13.3833 21.7375 14.6833 21.2125 15.9C20.6875 17.1167 19.975 18.175 19.075 19.075C18.175 19.975 17.1167 20.6875 15.9 21.2125C14.6833 21.7375 13.3833 22 12 22ZM12 20C14.2167 20 16.1042 19.2208 17.6625 17.6625C19.2208 16.1042 20 14.2167 20 12C20 9.78333 19.2208 7.89583 17.6625 6.3375C16.1042 4.77917 14.2167 4 12 4C9.78333 4 7.89583 4.77917 6.3375 6.3375C4.77917 7.89583 4 9.78333 4 12C4 14.2167 4.77917 16.1042 6.3375 17.6625C7.89583 19.2208 9.78333 20 12 20Z"
			fill="currentColor"
		/>
	</svg>
);

const IconLockedSmall = () => (
	<svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
		<path
			d="M6 22C5.45 22 4.97917 21.8042 4.5875 21.4125C4.19583 21.0208 4 20.55 4 20V10C4 9.45 4.19583 8.97917 4.5875 8.5875C4.97917 8.19583 5.45 8 6 8H7V6C7 4.61667 7.4875 3.4375 8.4625 2.4625C9.4375 1.4875 10.6167 1 12 1C13.3833 1 14.5625 1.4875 15.5375 2.4625C16.5125 3.4375 17 4.61667 17 6V8H18C18.55 8 19.0208 8.19583 19.4125 8.5875C19.8042 8.97917 20 9.45 20 10V20C20 20.55 19.8042 21.0208 19.4125 21.4125C19.0208 21.8042 18.55 22 18 22H6ZM6 20H18V10H6V20ZM12 17C12.55 17 13.0208 16.8042 13.4125 16.4125C13.8042 16.0208 14 15.55 14 15C14 14.45 13.8042 13.9792 13.4125 13.5875C13.0208 13.1958 12.55 13 12 13C11.45 13 10.9792 13.1958 10.5875 13.5875C10.1958 13.9792 10 14.45 10 15C10 15.55 10.1958 16.0208 10.5875 16.4125C10.9792 16.8042 11.45 17 12 17ZM9 8H15V6C15 5.16667 14.7083 4.45833 14.125 3.875C13.5417 3.29167 12.8333 3 12 3C11.1667 3 10.4583 3.29167 9.875 3.875C9.29167 4.45833 9 5.16667 9 6V8Z"
			fill="currentColor"
		/>
	</svg>
);

// Menu-item leading icon (ORISO icon master file): check_box_400_24px for
// "Select multiple conversations". currentColor inherits the menu text colour.
const IconCheckBoxMenu = () => (
	<svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden>
		<path
			d="M8.83333 13.5L14.7083 7.625L13.5417 6.45833L8.83333 11.1667L6.45833 8.79167L5.29167 9.95833L8.83333 13.5ZM4.16667 17.5C3.70833 17.5 3.31597 17.3368 2.98958 17.0104C2.66319 16.684 2.5 16.2917 2.5 15.8333V4.16667C2.5 3.70833 2.66319 3.31597 2.98958 2.98958C3.31597 2.66319 3.70833 2.5 4.16667 2.5H15.8333C16.2917 2.5 16.684 2.66319 17.0104 2.98958C17.3368 3.31597 17.5 3.70833 17.5 4.16667V15.8333C17.5 16.2917 17.3368 16.684 17.0104 17.0104C16.684 17.3368 16.2917 17.5 15.8333 17.5H4.16667Z"
			fill="currentColor"
		/>
	</svg>
);

const STATE_ICON: Record<CaseHandoverActionState, React.ComponentType | null> =
	{
		requestAccess: IconLockedSmall,
		awaitingApproval: IconClockSmall,
		accessGranted: IconCheckSmall,
		accessDenied: null
	};

export const CaseHandoverActionButton = ({
	labels,
	state,
	batchMode = false,
	selected = false,
	disabled = false,
	describedBy,
	surfaceRef,
	onRequestAccess,
	tourTarget,
	onToggleSelect,
	onSelectMultiple,
	size = 'compact',
	batchMenuItems,
	statusMenuItems
}: CaseHandoverActionButtonProps) => {
	const [menuOpen, setMenuOpen] = useState(false);
	const rootRef = useRef<HTMLDivElement | null>(null);
	const toggleRef = useRef<HTMLButtonElement | null>(null);
	const menuRef = useRef<HTMLDivElement | null>(null);
	const menuId = useId();
	// Same placement chain as the chat-room menu: beside the card first, then
	// below/above. The hook follows scroll and resize on its own.
	const menuPosition = useChatMenuPosition({
		open: menuOpen,
		anchorRef: toggleRef,
		menuRef,
		surfaceRef,
		width: HANDOVER_MENU_WIDTH
	});
	const placement = menuPosition['--chat-menu-placement'];

	useEffect(() => {
		if (!menuOpen) {
			return;
		}
		const handleOutsidePointer = (event: MouseEvent | TouchEvent) => {
			const target = event.target as Node | null;
			// The menu is portalled to the body, so it is not inside rootRef.
			if (
				rootRef.current &&
				target &&
				!rootRef.current.contains(target) &&
				!menuRef.current?.contains(target)
			) {
				setMenuOpen(false);
			}
		};
		const handleEscape = (event: KeyboardEvent) => {
			if (event.key === 'Escape') {
				setMenuOpen(false);
				// Back to the chevron that opened it (menu button pattern).
				toggleRef.current?.focus();
			}
		};
		document.addEventListener('mousedown', handleOutsidePointer);
		document.addEventListener('touchstart', handleOutsidePointer);
		document.addEventListener('keydown', handleEscape);
		return () => {
			document.removeEventListener('mousedown', handleOutsidePointer);
			document.removeEventListener('touchstart', handleOutsidePointer);
			document.removeEventListener('keydown', handleEscape);
		};
	}, [menuOpen]);

	// Keyboard users land on the first item when the menu opens.
	useEffect(() => {
		if (!menuOpen) return;
		menuRef.current
			?.querySelector<HTMLElement>('[role="menuitem"]')
			?.focus({ preventScroll: true });
	}, [menuOpen]);

	// Granted/pending cases cannot be requested again, in either mode.
	const isLocked = state === 'accessGranted' || state === 'awaitingApproval';
	const isStatusPill = batchMode ? isLocked : state !== 'requestAccess';
	const isSelection = batchMode && !isLocked;
	const statusLabel =
		state === 'awaitingApproval'
			? batchMode && labels.awaitingApprovalShort
				? labels.awaitingApprovalShort
				: labels.awaitingApproval
			: state === 'accessGranted'
				? labels.accessGranted
				: state === 'accessDenied'
					? labels.accessDenied
					: labels.requestAccess;
	const StateIcon = STATE_ICON[state];
	// Explicit variants: outlined = not chosen, tonal (grey) = selected, the
	// same chosen state as an appointment split button (Frank, 2 Dec 2026).
	const variant: SplitButtonVariant =
		isSelection && selected ? 'tonal' : 'outlined';

	const menuItems: Array<
		Omit<CaseHandoverMenuItem, 'onSelect'> & {
			onSelect?: () => void;
			Icon?: React.ComponentType;
		}
	> = batchMode
		? isSelection
			? (batchMenuItems ?? [])
			: (statusMenuItems ?? [])
		: [
				{
					key: 'selectMultiple',
					title: labels.selectMultipleTitle,
					description: labels.selectMultipleDescription,
					Icon: IconCheckBoxMenu,
					onSelect: onSelectMultiple
				}
			];

	return (
		<div
			className={clsx(
				'sessionsListItem__handoverAction',
				isStatusPill && 'sessionsListItem__handoverAction--status',
				isSelection && 'sessionsListItem__handoverAction--select',
				size === 'xsmall' && 'sessionsListItem__handoverAction--inRow',
				// Pending/granted pills in the same list take the same free row,
				// so "Warten auf Freigabe" is not cut next to Mail and Audio.
				batchMode &&
					isLocked &&
					'sessionsListItem__handoverAction--wide',
				isStatusPill &&
					state === 'accessDenied' &&
					'sessionsListItem__handoverAction--denied'
			)}
			ref={rootRef}
			data-cy="case-handover-action"
			// The card underneath opens the session on click/Enter; this
			// control and its portalled menu must not trigger that.
			onClick={(event) => event.stopPropagation()}
			onKeyDown={(event) => {
				if (event.key === 'Enter' || event.key === ' ') {
					event.stopPropagation();
				}
			}}
		>
			<MenuBackdrop
				open={menuOpen}
				spotlightRef={surfaceRef}
				onClose={() => {
					setMenuOpen(false);
					toggleRef.current?.focus();
				}}
				zIndex={CARD_MENU_BACKDROP_LAYER}
			/>
			<SplitButton
				size={size}
				fullWidth={size === 'xsmall'}
				variant={variant}
				label={statusLabel}
				icon={StateIcon ? <StateIcon /> : undefined}
				mainDisabled={isStatusPill || (isSelection && disabled)}
				onClick={() => {
					if (!batchMode && state === 'requestAccess') {
						onRequestAccess?.();
					}
				}}
				selection={
					isSelection
						? {
								checked: selected,
								onChange: () => onToggleSelect?.(),
								label: labels.selectCase,
								describedBy,
								dataCy: 'case-handover-action-select'
							}
						: undefined
				}
				onToggleMenu={
					menuItems.length > 0
						? () => setMenuOpen((open) => !open)
						: undefined
				}
				open={menuOpen}
				menuLabel={labels.menuLabel}
				mainOpensMenu={false}
				menuPopup="menu"
				menuId={menuId}
				trailingRef={toggleRef}
				mainDataCy="case-handover-action-primary"
				trailingDataCy="case-handover-action-menu-toggle"
				tourTarget={tourTarget}
			/>
			{menuOpen &&
				createPortal(
					<div
						ref={menuRef}
						className="sessionsListItem__handoverActionMenu"
						role="menu"
						id={menuId}
						// Part of the card: keeps the search panel open.
						data-search-keep-open
						aria-label={labels.menuLabel}
						data-placement={placement}
						style={{ ...menuPosition, zIndex: CARD_MENU_LAYER }}
						// Portalled nodes still bubble through the React tree,
						// so without this a click on the menu chrome would open
						// the session card underneath.
						onClick={(event) => event.stopPropagation()}
						onKeyDown={handleMenuKeyDown}
					>
						{menuItems.map((item) => (
							<button
								type="button"
								key={item.key}
								role="menuitem"
								className="sessionsListItem__handoverActionMenuItem"
								onClick={(event) => {
									event.stopPropagation();
									setMenuOpen(false);
									// The chevron keeps focus unless the action moves it.
									toggleRef.current?.focus();
									item.onSelect?.();
								}}
								data-cy={`case-handover-menu-${item.key}`}
							>
								{item.Icon && (
									<span className="sessionsListItem__handoverActionMenuItemIcon">
										<item.Icon />
									</span>
								)}
								<span className="sessionsListItem__handoverActionMenuItemText">
									<span className="sessionsListItem__handoverActionMenuItemTitle">
										{item.title}
									</span>
									{item.description && (
										<span className="sessionsListItem__handoverActionMenuItemDescription">
											{item.description}
										</span>
									)}
								</span>
							</button>
						))}
					</div>,
					document.body
				)}
		</div>
	);
};
