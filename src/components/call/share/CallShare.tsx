import * as React from 'react';
import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState
} from 'react';
import { useTranslation } from 'react-i18next';
import { Drawer, Popover, PopoverActions } from '@mui/material';
import ShareOutlinedIcon from '@mui/icons-material/ShareOutlined';
import { CallSharePanel } from './CallSharePanel';
import {
	CallShareSettings,
	defaultCallShareSettings,
	detectWebShare,
	effectiveCallShareSettings,
	WebShare
} from './callShareSettings';
import type { GuestAccountMode } from '../../guestAccountMode/guestAccountMode';
import type { CallGuest } from './callGuests';
import './callShare.scss';

/** Above `.group-call-widget` (10000): the surfaces are portalled to the body. */
const CALL_SHARE_LAYER = 10001;
/** In fullscreen only the fullscreen element is drawn; portal into it. */
const portalTarget = () => document.fullscreenElement ?? document.body;

export interface CallShareProps {
	/** The guest link of this one call (backend later; #1794). */
	link: string;
	/**
	 * Desktop: popover anchored at the toolbar button. Phone: bottom sheet.
	 * The caller decides the breakpoint, like `M3Dialog.fullScreen`.
	 */
	layout: 'desktop' | 'phone';
	defaultOpen?: boolean;
	initialSettings?: CallShareSettings;
	/** Controlled: what the link really has (server state); wins over local state. */
	settings?: CallShareSettings;
	onSettingsChange?: (settings: CallShareSettings) => void;
	onCopy?: (link: string) => void | Promise<void>;
	/** Omitted: the browser's own `navigator.share`, if any. `null`: hidden. */
	webShare?: WebShare | null;
	defaultQrOpen?: boolean;
	/** UserService#1662: the modes platform and Träger allow; absent: all. */
	allowedGuestAccountModes?: readonly GuestAccountMode[];
	/** #1052: the guests in the call now, listed with "Entfernen". */
	guests?: readonly CallGuest[];
	/** #1052: absent hides the guest list (stories, calls without guests). */
	onRemoveGuest?: (guest: CallGuest) => Promise<void>;
}

/**
 * The share button of the call toolbar and what it opens (#1794): a popover
 * above the button on desktop, a bottom sheet on phones. Host side, next to
 * the Element Call iframe — no widget capability needed (Shazia, #1794).
 */
/** Below this much room above the button, the popover is not capped (#2900). */
const MIN_ROOM = 240;
/** The popover's 12px gap to the toolbar plus MUI's 16px margin at the top. */
const ROOM_MARGIN = 12 + 16;

export const CallShare = ({
	link,
	layout,
	defaultOpen = false,
	initialSettings,
	settings: controlled,
	onSettingsChange,
	onCopy,
	webShare,
	defaultQrOpen,
	allowedGuestAccountModes,
	guests,
	onRemoveGuest
}: CallShareProps) => {
	const { t } = useTranslation();
	const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
	const [open, setOpen] = useState(defaultOpen);
	const [stored, setStored] = useState<CallShareSettings>(
		() => initialSettings ?? defaultCallShareSettings()
	);
	// A new link is another call: start from its own settings again.
	const [storedFor, setStoredFor] = useState(link);
	if (storedFor !== link) {
		setStoredFor(link);
		setStored(initialSettings ?? defaultCallShareSettings());
	}
	const settings = effectiveCallShareSettings(
		controlled ?? stored,
		allowedGuestAccountModes
	);
	const [share] = useState<WebShare | null>(() =>
		webShare === undefined ? detectWebShare() : webShare
	);

	const popoverActions = useRef<PopoverActions>(null);
	/*
	 * #2900: as the call's own menus, the popover takes at most the room
	 * above the button and scrolls inside it, so it never covers the
	 * toolbar (the 12px gap) or runs off the top (MUI's 16px margin).
	 */
	const [room, setRoom] = useState<number | undefined>(undefined);
	const measureRoom = useCallback(() => {
		if (!anchor) return;
		const above = Math.floor(
			anchor.getBoundingClientRect().top - ROOM_MARGIN
		);
		// Only where the room is useful: in the call the button sits in the
		// box's top corner, and a cap there left a panel a few pixels high.
		// Without one, MUI keeps the panel on screen as before.
		setRoom(above >= MIN_ROOM ? above : undefined);
	}, [anchor]);
	// A window resize moves the button without changing the panel's size.
	useEffect(() => {
		if (!open) return undefined;
		window.addEventListener('resize', measureRoom);
		return () => window.removeEventListener('resize', measureRoom);
	}, [open, measureRoom]);
	// The popover grows upwards from the button: re-anchor when it grows.
	// The panel reports its size once as it opens, so the room is measured
	// on every open, too.
	const reanchor = useCallback(() => {
		measureRoom();
		popoverActions.current?.updatePosition();
	}, [measureRoom]);
	// Placed again once the new height limit is on the paper.
	useLayoutEffect(() => {
		popoverActions.current?.updatePosition();
	}, [room]);

	const close = () => setOpen(false);
	// The panel lives in the portal it opened in: a fullscreen change would
	// leave it behind the new top layer.
	useEffect(() => {
		if (!open) return;
		const onFullscreenChange = () => setOpen(false);
		document.addEventListener('fullscreenchange', onFullscreenChange);
		return () =>
			document.removeEventListener(
				'fullscreenchange',
				onFullscreenChange
			);
	}, [open]);
	const panel = (
		<CallSharePanel
			// Another link is another call: a fresh panel drops its QR code and
			// ignores copy results that finish for the old link.
			key={link}
			link={link}
			settings={settings}
			onSettingsChange={(next) => {
				const effective = effectiveCallShareSettings(
					next,
					allowedGuestAccountModes
				);
				setStored(effective);
				onSettingsChange?.(effective);
			}}
			onClose={close}
			webShare={share}
			onCopy={onCopy}
			defaultQrOpen={defaultQrOpen}
			allowedGuestAccountModes={allowedGuestAccountModes}
			onContentResize={layout === 'desktop' ? reanchor : undefined}
			guests={guests}
			onRemoveGuest={onRemoveGuest}
		/>
	);

	return (
		<>
			<button
				ref={setAnchor}
				type="button"
				className={`callShare__trigger${
					open ? ' callShare__trigger--active' : ''
				}`}
				aria-label={t('calls.share.open')}
				aria-haspopup="dialog"
				aria-expanded={open}
				onClick={() => setOpen((value) => !value)}
			>
				<span className="callShare__triggerInner">
					<ShareOutlinedIcon aria-hidden />
				</span>
			</button>
			{layout === 'desktop' ? (
				<Popover
					action={popoverActions}
					open={open && anchor !== null}
					anchorEl={anchor}
					onClose={close}
					anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
					transformOrigin={{
						vertical: 'bottom',
						horizontal: 'center'
					}}
					slotProps={{
						paper: {
							className: 'callShare__popover',
							style:
								room === undefined
									? undefined
									: { maxHeight: room }
						}
					}}
					sx={{ zIndex: CALL_SHARE_LAYER }}
					container={portalTarget}
				>
					{panel}
				</Popover>
			) : (
				<Drawer
					anchor="bottom"
					open={open}
					onClose={close}
					PaperProps={{ className: 'callShare__sheet' }}
					sx={{ zIndex: CALL_SHARE_LAYER }}
					container={portalTarget}
				>
					<span className="callShare__handle" aria-hidden />
					{panel}
				</Drawer>
			)}
		</>
	);
};
