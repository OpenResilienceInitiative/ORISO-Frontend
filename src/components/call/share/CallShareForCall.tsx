import * as React from 'react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
	apiCreateCallShareLink,
	apiRemoveCallShareGuest,
	apiUpdateCallShareLink,
	type CallShareLink
} from '../../../api/apiCallShareLink';
import { CallShare, type CallShareProps } from './CallShare';
import type { CallShareSettings } from './callShareSettings';
import { useCallGuests } from './useCallGuests';

/**
 * Right after joining, the server may not see the counsellor in the call yet
 * (404); ask again a few times before giving up on the button.
 */
export const SHARE_LINK_RETRY_MS = 3000;
const SHARE_LINK_ATTEMPTS = 5;
/**
 * After the quick attempts, keep asking slowly, and at once when the window
 * comes back into focus: this button is the one place for the call's link
 * (#2900, ORISO-ElementCall#239), so a slow server at call start must not
 * leave the counsellor without it for the whole call.
 */
export const SHARE_LINK_SLOW_RETRY_MS = 30000;

export interface CallShareForCallProps {
	/** Room of the conversation behind the call (`CallData.signalRoomId`). */
	sourceRoomId: string;
	callId: string;
	layout: CallShareProps['layout'];
	/**
	 * #1052: the call's own room (`mediaRoomOf`), where its guests sit.
	 * Absent: the call runs in the conversation room and has no guest list.
	 */
	mediaRoomId?: string | null;
	/** Changes when the Matrix client is replaced; the guest watch re-attaches. */
	clientGeneration?: number;
	/**
	 * Whether the button is on screen, on every change: false until the link
	 * is there, and while there is nothing to offer. The call keeps a place
	 * free for it only while it is (`org.oriso.call.host_share`).
	 */
	onShownChange?: (shown: boolean) => void;
	/**
	 * #2902 review: true once the quick attempts found no link, false when
	 * one arrives after all. The call then shows its own share button
	 * meanwhile (`invite_available`, ORISO-ElementCall#239).
	 */
	onLinkMissing?: (missing: boolean) => void;
}

/**
 * The share button wired to the call's own link (#1794, UserService#1487).
 * No button when the server says the call cannot be shared; a setting the
 * server did not take snaps back to what the link really has.
 */
export const CallShareForCall = ({
	sourceRoomId,
	callId,
	layout,
	mediaRoomId,
	clientGeneration,
	onShownChange,
	onLinkMissing
}: CallShareForCallProps) => {
	const [link, setLink] = useState<CallShareLink | null>(null);
	const guests = useCallGuests(
		sourceRoomId,
		mediaRoomId,
		clientGeneration,
		link?.serviceMatrixUserIds
	);
	const [settings, setSettings] = useState<CallShareSettings | null>(null);
	// Only the latest change may set the switches; older answers are stale.
	const latest = useRef(0);
	// What the server last confirmed: a failed change falls back to this.
	const confirmed = useRef<CallShareSettings | null>(null);
	const queue = useRef<Promise<void>>(Promise.resolve());
	// Counts calls: answers that belong to an earlier call are dropped.
	const call = useRef(0);
	const onLinkMissingRef = useRef(onLinkMissing);
	useLayoutEffect(() => {
		onLinkMissingRef.current = onLinkMissing;
	});

	useEffect(() => {
		let active = true;
		let timer: ReturnType<typeof setTimeout> | undefined;
		call.current += 1;
		// A change still out for the previous call must not hold this one up.
		queue.current = Promise.resolve();
		setLink(null);
		let found = false;
		let asking = false;
		const ask = (attempt: number) => {
			asking = true;
			clearTimeout(timer);
			return apiCreateCallShareLink({ sourceRoomId, callId }).then(
				(created) => {
					asking = false;
					if (!active) return;
					if (!created) {
						if (attempt >= SHARE_LINK_ATTEMPTS)
							onLinkMissingRef.current?.(true);
						timer = setTimeout(
							() => ask(attempt + 1),
							attempt < SHARE_LINK_ATTEMPTS
								? SHARE_LINK_RETRY_MS
								: SHARE_LINK_SLOW_RETRY_MS
						);
						return;
					}
					found = true;
					onLinkMissingRef.current?.(false);
					confirmed.current = created.settings;
					setLink(created);
					setSettings(created.settings);
				}
			);
		};
		// Back in focus after the quick attempts: ask now, not at the next slow turn.
		const askAgain = () => {
			if (found || asking || document.visibilityState === 'hidden')
				return;
			ask(SHARE_LINK_ATTEMPTS);
		};
		window.addEventListener('focus', askAgain);
		document.addEventListener('visibilitychange', askAgain);
		ask(1);
		return () => {
			active = false;
			clearTimeout(timer);
			// Gone with the button: the call need not show its own any more.
			onLinkMissingRef.current?.(false);
			window.removeEventListener('focus', askAgain);
			document.removeEventListener('visibilitychange', askAgain);
		};
	}, [sourceRoomId, callId]);

	// #2900: the one place for the call's link, whatever its account policy.
	const shown = !!link && !!settings;
	const onShownChangeRef = useRef(onShownChange);
	useLayoutEffect(() => {
		onShownChangeRef.current = onShownChange;
	});
	useEffect(() => {
		onShownChangeRef.current?.(shown);
	}, [shown]);
	// Gone with the button: whoever listens must not keep a place for it.
	useEffect(() => () => onShownChangeRef.current?.(false), []);

	if (!link || !settings || !shown) return null;

	// One PATCH at a time, so an older change can never land after a newer one.
	// A change replaced before it was sent is skipped: the newer one carries both
	// settings.
	const change = (next: CallShareSettings) => {
		const request = ++latest.current;
		const forCall = call.current;
		setSettings(next);
		queue.current = queue.current.then(() => {
			if (request !== latest.current || forCall !== call.current) return;
			return apiUpdateCallShareLink(link.id, next)
				.then((saved) => {
					if (forCall !== call.current) return;
					confirmed.current = saved;
					if (request === latest.current) setSettings(saved);
				})
				.catch(() => {
					if (forCall === call.current && request === latest.current)
						setSettings(confirmed.current);
				});
		});
	};

	return (
		<CallShare
			link={link.url}
			layout={layout}
			settings={settings}
			onSettingsChange={change}
			allowedGuestAccountModes={link.allowedGuestAccountModes}
			guests={guests}
			onRemoveGuest={
				mediaRoomId
					? (guest) =>
							apiRemoveCallShareGuest(link.id, guest.matrixUserId)
					: undefined
			}
		/>
	);
};
