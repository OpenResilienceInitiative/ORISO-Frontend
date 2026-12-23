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

const toWindows = (dto: DeletionWindowsDTO | null | undefined) => ({
	session: parseIsoDuration(dto?.sessionReadWindow),
	groupChat: parseIsoDuration(dto?.groupChatReadWindow)
});

const accountWindow = (dto: DeletionWindowsDTO | null | undefined) =>
	parseIsoDuration(dto?.accountReadWindow);

/**
 * Asked afresh each time `enabled` turns on: the platform can change a window
 * while the page stays open, and a dialog must name what this deletion will
 * use. `unknown` while loading, on error and once `enabled` is off again.
 */
const useFreshWindows = <T>(
	enabled: boolean,
	read: (dto: DeletionWindowsDTO | null | undefined) => T,
	unknown: T
): T => {
	const [windows, setWindows] = useState<T>(unknown);
	useEffect(() => {
		if (!enabled) return undefined;
		let current = true;
		apiGetDeletionWindows()
			.then((dto) => {
				if (current) setWindows(read(dto));
			})
			.catch(() => undefined);
		return () => {
			current = false;
			setWindows(unknown);
		};
	}, [enabled, read, unknown]);
	return windows;
};

/**
 * ORISO-Frontend#2974, ADR-049 D1: the exact read windows the server applies
 * when an advice seeker deletes a chat or an owner a Gesprächskreis
 * (GET /service/users/deletion-windows). `enabled` is the open delete dialog;
 * null is unknown, so the dialog never names a made-up number.
 */
export const useSeekerDeletionWindows = (
	enabled: boolean
): SeekerDeletionWindows => useFreshWindows(enabled, toWindows, UNKNOWN);

/**
 * ORISO-Frontend#2974: how long the counsellor can keep reading after the
 * advice seeker deletes the whole account (`accountReadWindow`,
 * UserService#2019); 0 is "immediately". Null as above, and from a server
 * without the field.
 */
export const useAccountDeletionWindow = (enabled: boolean): number | null =>
	useFreshWindows(enabled, accountWindow, null);
