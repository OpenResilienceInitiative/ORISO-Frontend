/**
 * One planned appointment as a split button (ADR-021): modality icon + date,
 * the arrow opens the appointment menu. The same button sits on a list card
 * that has a next appointment and below the room header.
 */
import * as React from 'react';
import {
	useContext,
	useEffect,
	useId,
	useLayoutEffect,
	useRef,
	useState
} from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import './appointmentSplitButton.styles.scss';
import { M3DialogContainerContext } from '../../m3Dialog/M3Dialog';
import { SplitButton } from '../../splitButton/SplitButton';
import { normalizeTimelineLocale } from '../futureTimelineTime';
import {
	ChatMenuDropdown,
	ChatMenuDropdownItem
} from '../../chatMenuDropdown/ChatMenuDropdown';
import { ReactComponent as EventBusyIcon } from '../../../resources/img/icons/timeline-event-busy.svg';
import { ReactComponent as CalendarOutlineIcon } from '../../../resources/img/icons/calendar_outline.svg';
import CheckIcon from '@mui/icons-material/Check';
import CloseIcon from '@mui/icons-material/Close';
import ContentCopyOutlinedIcon from '@mui/icons-material/ContentCopyOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import EventRepeatOutlinedIcon from '@mui/icons-material/EventRepeatOutlined';
import NotificationsOutlinedIcon from '@mui/icons-material/NotificationsOutlined';
import SettingsOutlinedIcon from '@mui/icons-material/SettingsOutlined';
import { MODALITY_ICON } from './AppointmentKindGlyph';
import { AppointmentPennant } from './AppointmentPennant';
import {
	entryMenu,
	type EntryMenuItem,
	formatEntrySlot,
	type FutureEntry,
	type TimelineRole
} from './timelineModel';

const MENU_ICON: Record<string, React.ElementType> = {
	edit: EditOutlinedIcon,
	reschedule: EventRepeatOutlinedIcon,
	cancel: EventBusyIcon,
	// Answering a request: the same icons as answering a move proposal in the calendar.
	confirm: CheckIcon,
	decline: CloseIcon,
	duplicate: ContentCopyOutlinedIcon,
	configure: SettingsOutlinedIcon,
	reminder: NotificationsOutlinedIcon,
	// FE#2494: an appointment with a colleague opens in the calendar.
	calendar: CalendarOutlineIcon
};

export type MenuAnchor = Pick<DOMRect, 'top' | 'bottom' | 'right'>;

export type AppointmentAction = (key: string, entry: FutureEntry) => void;

const MENU_WIDTH = 320;
const MENU_GAP = 8;
const VIEWPORT_INSET = 8;

/**
 * Where the menu sits: below the arrow, or above it when it would leave the
 * window below and fits above. When it fits neither way it stays whole and
 * covers the arrow; its own stylesheet caps it at the window's height and it
 * scrolls inside its frame.
 */
export const entryMenuPosition = (
	anchor: MenuAnchor,
	menuHeight: number,
	viewport: { width: number; height: number }
): { top: number; left: number } => {
	const below = anchor.bottom + MENU_GAP;
	const roomBelow = viewport.height - below - VIEWPORT_INSET;
	const roomAbove = anchor.top - MENU_GAP - VIEWPORT_INSET;
	const left = Math.max(
		VIEWPORT_INSET,
		Math.min(
			anchor.right - MENU_WIDTH,
			viewport.width - MENU_WIDTH - VIEWPORT_INSET
		)
	);
	if (menuHeight <= roomBelow) return { top: below, left };
	if (menuHeight <= roomAbove)
		return { top: anchor.top - MENU_GAP - menuHeight, left };
	return {
		top: Math.max(
			VIEWPORT_INSET,
			viewport.height - VIEWPORT_INSET - menuHeight
		),
		left
	};
};

/**
 * The menu's frame when it opens inside a host other than the window (the
 * practice preview's demo phone, P0 Übungen): the host is the containing
 * block of `position: fixed` and may be scaled, so the anchor is moved into
 * the host's own, unscaled pixels.
 */
export interface EntryMenuFrame {
	anchor: MenuAnchor;
	viewport: { width: number; height: number };
}

export const entryMenuFrame = (
	anchor: MenuAnchor,
	host: HTMLElement | null
): EntryMenuFrame => {
	if (!host) {
		return {
			anchor,
			viewport: { width: window.innerWidth, height: window.innerHeight }
		};
	}
	const box = host.getBoundingClientRect();
	const scale = host.clientWidth > 0 ? box.width / host.clientWidth : 1;
	return {
		anchor: {
			top: (anchor.top - box.top) / scale,
			bottom: (anchor.bottom - box.top) / scale,
			right: (anchor.right - box.left) / scale
		},
		viewport: { width: host.clientWidth, height: host.clientHeight }
	};
};

export const EntryMenu = ({
	entry,
	role,
	anchor,
	opener,
	onClose,
	onAction,
	id,
	items: ownItems
}: {
	entry: FutureEntry;
	role: TimelineRole;
	anchor: MenuAnchor;
	/** A menu of its own (an appointment with a colleague, FE#2494). */
	items?: EntryMenuItem[];
	/** The id the opener's `aria-controls` names. */
	id?: string;
	/** The control that toggles the menu: a press on it is not "outside". */
	opener?: React.RefObject<HTMLElement | null>;
	onClose: () => void;
	onAction?: AppointmentAction;
}) => {
	const { t } = useTranslation();
	const items = ownItems ?? entryMenu(entry, role, t);
	const ref = useRef<HTMLDivElement>(null);
	// Where dialogs open (the demo phone in the practice preview); unset in
	// the app, where the menu opens over the window as before.
	const host = useContext(M3DialogContainerContext);
	const frame = entryMenuFrame(anchor, host);
	const [menuHeight, setMenuHeight] = useState(0);
	useLayoutEffect(() => {
		setMenuHeight(ref.current?.getBoundingClientRect().height ?? 0);
	}, [items.length]);
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
		const onDown = (e: MouseEvent) =>
			!ref.current?.contains(e.target as Node) &&
			!opener?.current?.contains(e.target as Node) &&
			onClose();
		// Capture: the card's appointment row stops keys from reaching the card.
		document.addEventListener('keydown', onKey, true);
		document.addEventListener('mousedown', onDown);
		return () => {
			document.removeEventListener('keydown', onKey, true);
			document.removeEventListener('mousedown', onDown);
		};
	}, [onClose, opener]);
	return createPortal(
		<div
			onClick={(e) => e.stopPropagation()}
			style={{
				position: 'fixed',
				zIndex: 1400,
				...entryMenuPosition(frame.anchor, menuHeight, frame.viewport)
			}}
		>
			<ChatMenuDropdown
				ref={ref}
				id={id}
				role="menu"
				ariaLabel={t(
					'sessionList.timeline.appointment.menuItems.label'
				)}
				data-cy="timeline-entry-menu"
				// The demo phone is only 320 px wide: the menu keeps its inset.
				style={{
					width: Math.min(
						MENU_WIDTH,
						frame.viewport.width - 2 * VIEWPORT_INSET
					)
				}}
			>
				{items.map((item) => {
					const ItemIcon = MENU_ICON[item.key];
					return (
						<ChatMenuDropdownItem
							key={item.key}
							role="menuitem"
							icon={ItemIcon && <ItemIcon />}
							title={item.title}
							description={item.description}
							disabled={item.disabled}
							onClick={() => {
								onClose();
								onAction?.(item.key, entry);
							}}
						/>
					);
				})}
			</ChatMenuDropdown>
		</div>,
		host ?? document.body
	);
};

export interface AppointmentSplitButtonProps {
	entry: FutureEntry;
	role: TimelineRole;
	/** Primary (red) on the open card, tonal (grey) everywhere else. */
	active?: boolean;
	/** `xsmall` (32px) on a list card, `compact` (40px) below the room header. */
	size?: 'xsmall' | 'compact';
	/** Stretch across the card (the row below its text). */
	fullWidth?: boolean;
	/**
	 * The main part opens the appointment's room. Omitted inside that room
	 * (below its header): the main part opens the same menu as the arrow.
	 */
	onOpen?: () => void;
	/** A menu entry was chosen (cancel, duplicate, configure, ...). */
	onAction?: AppointmentAction;
	/**
	 * Outlined, for a case found in the handover search (ADR-024): the
	 * appointment is information there, the select button below is the action.
	 */
	quiet?: boolean;
}

export const AppointmentSplitButton = ({
	entry,
	role,
	active = false,
	size = 'xsmall',
	fullWidth = false,
	onOpen,
	onAction,
	quiet = false
}: AppointmentSplitButtonProps) => {
	const { t, i18n } = useTranslation();
	const locale = normalizeTimelineLocale(
		i18n.resolvedLanguage,
		i18n.language
	);
	// FE#2287: "Angefragt · <time>". The state comes first, so a phone that
	// cuts the label short still says it is only a request.
	const label = entry.requested
		? `${t('sessionList.timeline.appointment.request.marker')} · ${formatEntrySlot(entry, locale)}`
		: formatEntrySlot(entry, locale);
	const [menuAnchor, setMenuAnchor] = useState<MenuAnchor | null>(null);
	const toggleRef = useRef<HTMLButtonElement | null>(null);
	const menuId = useId();
	const Icon = MODALITY_ICON[entry.modality];
	const toggleMenu = () => {
		const arrow = toggleRef.current?.getBoundingClientRect();
		if (menuAnchor || !arrow) {
			setMenuAnchor(null);
			return;
		}
		// On a card the kind sits beside the button: the menu ends with the card's text.
		const row = toggleRef.current?.closest(
			'[data-cy="session-card-appointment"]'
		);
		setMenuAnchor({
			top: arrow.top,
			bottom: arrow.bottom,
			right: row ? row.getBoundingClientRect().right - 16 : arrow.right
		});
	};
	return (
		<>
			<SplitButton
				size={size}
				fullWidth={fullWidth}
				variant={active ? 'primary' : quiet ? 'outlined' : 'tonal'}
				label={label}
				icon={<Icon />}
				mainOpensMenu={!onOpen}
				onClick={onOpen ?? toggleMenu}
				onToggleMenu={toggleMenu}
				open={Boolean(menuAnchor)}
				menuLabel={t('sessionList.timeline.appointment.menu')}
				menuPopup="menu"
				menuId={menuId}
				trailingRef={toggleRef}
			/>
			{menuAnchor && (
				<EntryMenu
					id={menuId}
					entry={entry}
					role={role}
					anchor={menuAnchor}
					opener={toggleRef}
					onClose={() => setMenuAnchor(null)}
					onAction={onAction}
				/>
			)}
		</>
	);
};

/**
 * The room's appointments as pennants hanging from the header divider
 * (FE#2494, replacing the split button of ADR-021). 1:1 rooms show them in
 * the topic's row (`sessionInfo__metaInfo`), group rooms right below the
 * header line. `extra` adds pennants of other kinds, e.g. the appointment
 * with the supervisor. `action` sits beside them, also with none.
 */
export const RoomNextAppointment = ({
	entry,
	role,
	onAction,
	action,
	extra = []
}: {
	entry?: FutureEntry;
	role: TimelineRole;
	onAction?: AppointmentAction;
	action?: React.ReactNode;
	extra?: {
		entry: FutureEntry;
		withLabel: string;
		withKind?: 'asker' | 'supervisor';
		/** Its own menu and actions (FE#2494: with the supervisor). */
		menuItems?: EntryMenuItem[];
		onAction?: AppointmentAction;
	}[];
}) =>
	entry || extra.length > 0 || action ? (
		<div
			className="roomNextAppointment roomAppointmentPennants"
			data-cy="room-next-appointment"
		>
			{entry && (
				<AppointmentPennant
					entry={entry}
					role={role}
					// Beside another kind, the phone tells them apart by icon.
					withKind={extra.length > 0 ? 'asker' : undefined}
					onAction={onAction}
				/>
			)}
			{extra.map((item) => (
				<AppointmentPennant
					key={item.entry.key}
					entry={item.entry}
					withLabel={item.withLabel}
					withKind={item.withKind}
					role={role}
					menuItems={item.menuItems}
					onAction={item.onAction ?? onAction}
				/>
			))}
			{action}
		</div>
	) : null;
