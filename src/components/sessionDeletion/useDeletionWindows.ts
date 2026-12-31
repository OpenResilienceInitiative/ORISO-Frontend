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

/**
 * Milliseconds, 0 is "immediately". `null`: the server did not say (failed
 * request, or no such field). `undefined`: the answer is still on its way, so
 * nothing may be confirmed yet.
 */
export type DeletionWindow = number | null | undefined;

export interface SeekerDeletionWindows {
	/** 1:1 counselling: the chat stays readable this long. */
	session: DeletionWindow;
	/** SELF_HELP: the same. */
	groupChat: DeletionWindow;
}

const LOADING: SeekerDeletionWindows = {
	session: undefined,
	groupChat: undefined
};

const toWindows = (dto: DeletionWindowsDTO | null | undefined) => ({
	session: parseIsoDuration(dto?.sessionReadWindow),
	groupChat: parseIsoDuration(dto?.groupChatReadWindow)
});

const accountWindow = (dto: DeletionWindowsDTO | null | undefined) =>
	parseIsoDuration(dto?.accountReadWindow);

/**
 * Asked afresh each time `enabled` turns on: the platform can change a window
 * while the page stays open, and a dialog must name what this deletion will
 * use. `loading` until the answer and once `enabled` is off again; a failed
 * request reads like an answer without the field.
 */
const useFreshWindows = <T>(
	enabled: boolean,
	read: (dto: DeletionWindowsDTO | null | undefined) => T,
	loading: T
): T => {
	const [windows, setWindows] = useState<T>(loading);
	useEffect(() => {
		if (!enabled) return undefined;
		let current = true;
		apiGetDeletionWindows()
			.then((dto) => {
				if (current) setWindows(read(dto));
			})
			.catch(() => {
				if (current) setWindows(read(null));
			});
		return () => {
			current = false;
			setWindows(loading);
		};
	}, [enabled, read, loading]);
	return windows;
};

/**
 * ORISO-Frontend#2974, ADR-049 D1: the exact read windows the server applies
 * when an advice seeker deletes a chat or an owner a Gesprächskreis
 * (GET /service/users/deletion-windows). `enabled` is the open delete dialog.
 */
export const useSeekerDeletionWindows = (
	enabled: boolean
): SeekerDeletionWindows => useFreshWindows(enabled, toWindows, LOADING);

/**
 * ORISO-Frontend#2974: how long the counsellor can keep reading after the
 * advice seeker deletes the whole account (`accountReadWindow`,
 * UserService#2019).
 */
export const useAccountDeletionWindow = (enabled: boolean): DeletionWindow =>
	useFreshWindows(enabled, accountWindow, undefined);
