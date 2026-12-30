import { useEffect, useState } from 'react';
import { apiGetAskerSessionList } from '../api/apiGetAskerSessionList';
import {
	ListItemInterface,
	STATUS_EMPTY
} from '../globalState/interfaces/SessionsDataInterface';

/**
 * True once the server lists a conversation in which the advice seeker has
 * written (status beyond the empty registration enquiry). Read once per
 * mount; failures count as "no enquiry", so nothing is recommended blindly.
 */
export const useAskerHasEnquiry = (enabled: boolean): boolean => {
	const [hasEnquiry, setHasEnquiry] = useState(false);
	useEffect(() => {
		if (!enabled) return undefined;
		let live = true;
		apiGetAskerSessionList()
			.then((response) => {
				if (!live) return;
				const sessions: ListItemInterface[] = response?.sessions ?? [];
				setHasEnquiry(
					sessions.some((item) => {
						// The status can arrive as text; a missing one is no enquiry.
						const status = Number(item?.session?.status);
						return Number.isFinite(status) && status > STATUS_EMPTY;
					})
				);
			})
			.catch(() => undefined);
		return () => {
			live = false;
		};
	}, [enabled]);
	return hasEnquiry;
};
