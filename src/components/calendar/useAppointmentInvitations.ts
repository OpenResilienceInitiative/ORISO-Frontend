import { useCallback, useEffect, useState } from 'react';
import {
	apiGetOwnDirectLinks,
	DIRECT_LINKS_CHANGED_EVENT
} from '../../api/apiDirectLinks';
import type { DirectLink } from '../conversationCreate/directLink/directLink';
import type { CalendarEntry } from './calendarModel';
import type { CalendarEntryInvitation } from './CalendarEntryInfo';

/**
 * FE#2597 *34: an appointment's direct invitation, for "Thema" and "Link
 * kopieren" in the Termin-Info. The invitation of a Direkteinladung carries
 * the appointment's id; otherwise an active link of the same conversation.
 */
export const invitationFor = (
	links: readonly DirectLink[],
	entry: CalendarEntry
): CalendarEntryInvitation | undefined => {
	if (entry.type !== 'appointment') return undefined;
	const link =
		links.find((l) => l.appointment?.id === entry.id) ??
		(entry.sessionId === undefined
			? undefined
			: links.find(
					(l) =>
						l.sessionId === entry.sessionId &&
						l.active &&
						!l.expired
				));
	return link ? { url: link.url, topic: link.topic || undefined } : undefined;
};

/** The counsellor's own links, read once and again when they change. */
export const useAppointmentInvitations = (enabled: boolean) => {
	const [links, setLinks] = useState<DirectLink[]>([]);
	useEffect(() => {
		if (!enabled) return undefined;
		let live = true;
		const load = () => {
			apiGetOwnDirectLinks()
				.then((result) => {
					if (live) setLinks(result);
				})
				// Without links the Termin-Info simply has no link card.
				.catch(() => undefined);
		};
		load();
		window.addEventListener(DIRECT_LINKS_CHANGED_EVENT, load);
		return () => {
			live = false;
			window.removeEventListener(DIRECT_LINKS_CHANGED_EVENT, load);
		};
	}, [enabled]);
	return useCallback(
		(entry: CalendarEntry) => invitationFor(links, entry),
		[links]
	);
};
