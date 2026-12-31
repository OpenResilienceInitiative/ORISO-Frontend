import type { SessionItemInterface } from '../globalState/interfaces/SessionsDataInterface';
import {
	PRACTICE_ENQUIRY_SESSION_ID,
	PRACTICE_MAIN_ROOM_ID
} from './practiceIds';
import type { PracticeWorld } from './practiceWorld';

// The standalone sandbox also owns its fetch. The network guard alone does
// not tell us whether this request will use the in-memory lists.
const sandboxes = new WeakMap<typeof fetch, () => PracticeWorld | null>();

export const registerPracticeFetch = (
	transport: typeof fetch,
	activeWorld: () => PracticeWorld | null
) => {
	sandboxes.set(transport, activeWorld);
};

export const getPracticeListWorld = () =>
	sandboxes.get(globalThis.fetch)?.() ?? null;

export const isCurrentPracticeEnquiry = (session?: SessionItemInterface) =>
	session?.id === PRACTICE_ENQUIRY_SESSION_ID &&
	session.matrixRoomId === PRACTICE_MAIN_ROOM_ID &&
	getPracticeListWorld() !== null;
