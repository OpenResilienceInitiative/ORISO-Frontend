import { useEffect, useState } from 'react';
import {
	apiGetDeletionWindows,
	DeletionWindowsDTO
} from '../../api/apiGetDeletionWindows';
import { DELETED_WITHIN_MS } from '../sessionsListItem/LiveChatDeletionNote';
import { parseIsoDuration } from './deletionWindow';

export interface DeletionWindows {
	/** A live chat the guest ended; ADR-044's 48 hours. */
	liveChat: number;
}

const WINDOWS: DeletionWindows = { liveChat: DELETED_WITHIN_MS };

/** ORISO-Frontend#2974: the windows that need no request. */
export const useDeletionWindows = (): DeletionWindows => WINDOWS;

export interface SeekerDeletionWindows {
	/** 1:1 counselling: the chat stays readable this long; null if unknown. */
	session: number | null;
	/** SELF_HELP: the same; null if unknown. */
	groupChat: number | null;
}

const UNKNOWN: SeekerDeletionWindows = { session: null, groupChat: null };

let request: Promise<SeekerDeletionWindows> | null = null;

const toWindows = (dto: DeletionWindowsDTO | null | undefined) => ({
	session: parseIsoDuration(dto?.sessionReadWindow),
	groupChat: parseIsoDuration(dto?.groupChatReadWindow)
});

/** Fetched once per page; a failure is not cached, so a later dialog asks again. */
const loadSeekerDeletionWindows = () => {
	request ??= apiGetDeletionWindows()
		.then(toWindows)
		.catch(() => {
			request = null;
			return UNKNOWN;
		});
	return request;
};

/** Tests only: forget the fetched windows. */
export const resetSeekerDeletionWindows = () => {
	request = null;
};

/**
 * ORISO-Frontend#2974, ADR-049 D1: the exact read windows the server applies
 * when an advice seeker deletes a chat (GET /service/users/deletion-windows).
 * Only asked when `enabled` (an advice seeker who can delete); null while
 * loading or on error, so the dialog never names a made-up number.
 */
export const useSeekerDeletionWindows = (
	enabled: boolean
): SeekerDeletionWindows => {
	const [windows, setWindows] = useState<SeekerDeletionWindows>(UNKNOWN);
	useEffect(() => {
		if (!enabled) return undefined;
		let current = true;
		loadSeekerDeletionWindows().then((loaded) => {
			if (current) setWindows(loaded);
		});
		return () => {
			current = false;
		};
	}, [enabled]);
	return windows;
};

/**
 * ORISO-Frontend#2974: how long the counsellor can keep reading after the
 * advice seeker deletes the whole account (`accountReadWindow`,
 * UserService#2019); 0 is "immediately". Asked afresh each time `enabled`
 * turns on: the platform can change the setting while the page stays open, and
 * the dialog must name what this deletion will use. Null while loading, on
 * error, or from a server without the field, so no number is made up.
 */
export const useAccountDeletionWindow = (enabled: boolean): number | null => {
	const [windowMs, setWindowMs] = useState<number | null>(null);
	useEffect(() => {
		if (!enabled) return undefined;
		let current = true;
		apiGetDeletionWindows()
			.then((dto) => {
				if (current) {
					setWindowMs(parseIsoDuration(dto?.accountReadWindow));
				}
			})
			.catch(() => undefined);
		return () => {
			current = false;
			setWindowMs(null);
		};
	}, [enabled]);
	return windowMs;
};
