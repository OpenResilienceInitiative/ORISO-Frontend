import { getModality, Modality } from '../../components/session/getModality';
import {
	type ListItemInterface,
	STATUS_ENQUIRY
} from '../interfaces/SessionsDataInterface';

/** A late page must not reattach presence after assignment or closure. */
const withQueuePresence = (
	source: ListItemInterface,
	target: ListItemInterface
): ListItemInterface => {
	const { session, consultant } = target;
	if (
		source.queuePresence &&
		source.session?.status === STATUS_ENQUIRY &&
		session?.status === STATUS_ENQUIRY &&
		session.id === source.session.id &&
		!consultant?.id &&
		!consultant?.consultantId &&
		!session.consultantMatrixUserId &&
		getModality(target) === Modality.LIVE_CHAT
	) {
		return { ...target, queuePresence: source.queuePresence };
	}
	return target;
};

/** What only the live queue knows about a row: presence and accept block. */
const withQueueFacts = (
	source: ListItemInterface,
	target: ListItemInterface
): ListItemInterface => {
	const row = withQueuePresence(source, target);
	return row !== target && source.acceptBlockedReason
		? { ...row, acceptBlockedReason: source.acceptBlockedReason }
		: row;
};

/** Room lookups omit the queue's presence. A fresh presence always wins. */
export const preserveQueuePresence = (
	previous: ListItemInterface,
	incoming: ListItemInterface
): ListItemInterface =>
	incoming.queuePresence ? incoming : withQueuePresence(previous, incoming);

/**
 * A live conversation can move between page reads. Keep its first position
 * and most recent data. Session IDs and group chat IDs are independent.
 */
export const mergeSessionRows = (
	...pages: ListItemInterface[][]
): ListItemInterface[] => {
	const rows = new Map<string | ListItemInterface, ListItemInterface>();
	for (const page of pages) {
		for (const row of page) {
			const id = (row.chat ?? row.session)?.id;
			// Never collapse unrelated rows that have no identifier.
			const key =
				id == null ? row : `${row.chat ? 'chat' : 'session'}:${id}`;
			const previous = rows.get(key);
			rows.set(
				key,
				previous ? preserveQueuePresence(previous, row) : row
			);
		}
	}
	return Array.from(rows.values());
};

/**
 * A registered guest can also appear in the live queue, even on a different
 * page. Keep registered fields and the queue's presence in either arrival order.
 * Within one window the API passes the registered feed first.
 */
export const mergeEnquiryRows = (
	first: ListItemInterface[],
	next: ListItemInterface[]
): ListItemInterface[] => {
	const byId = new Map(first.map((row) => [row.session?.id, row]));
	for (const row of next) {
		const id = row.session?.id;
		const existing = byId.get(id);
		if (!existing) byId.set(id, row);
		else if (row.queuePresence) {
			byId.set(id, withQueueFacts(row, existing));
		} else if (existing.queuePresence) {
			byId.set(id, withQueueFacts(existing, row));
		}
	}
	return Array.from(byId.values());
};
