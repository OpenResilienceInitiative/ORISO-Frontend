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

/** Room lookups omit the queue's presence. A fresh presence always wins. */
export const preserveQueuePresence = (
	previous: ListItemInterface,
	incoming: ListItemInterface
): ListItemInterface =>
	incoming.queuePresence ? incoming : withQueuePresence(previous, incoming);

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
			byId.set(id, withQueuePresence(row, existing));
		} else if (existing.queuePresence) {
			byId.set(id, withQueuePresence(existing, row));
		}
	}
	return Array.from(byId.values());
};
