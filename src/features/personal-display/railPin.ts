import { useCallback, useContext, useEffect } from 'react';
import { apiPatchUserData } from '../../api/apiPatchUserData';
import { UserDataContext } from '../../globalState/context/UserDataContext';
import { UserDataInterface } from '../../globalState/interfaces/UserDataInterface';

/** Profile fields that pin an optional item into the navigation rail. */
export type RailPinField = 'displayViaSidebar' | 'languageViaSidebar';

type PinValue = UserDataInterface[RailPinField];

/** Per field: PATCHes go out one after another, in the user's order. */
interface FieldQueue {
	/** Settles when the last queued PATCH has settled. */
	tail: Promise<void>;
	/** The newest request; only its failure rolls back. */
	latest: symbol | null;
	/** PATCHes queued or in flight. */
	pending: number;
	/** What the server holds: read before the first PATCH, then each success. */
	confirmed: PinValue;
}

const queues = new Map<RailPinField, FieldQueue>();

/**
 * The newest user data seen by any mounted pin (the rail is mounted for
 * the whole session), so a late rollback after the profile page closed
 * does not write back an old snapshot.
 */
let sharedUserData: UserDataInterface | undefined;

/**
 * A rail pin saved in the profile (UserService GET/PATCH /users/data), for
 * counsellors and askers. On by default: `true`, `null` and a missing field
 * (a UserService that does not send it yet) all mean pinned; only an
 * explicit `false` unpins it.
 *
 * The setter updates UserDataContext optimistically, so the rail and the
 * profile switch agree at once. PATCHes of one field are sent one after
 * another, so the server keeps the last choice. When the newest one fails,
 * only this field goes back to the value the server last confirmed, on the
 * newest user data, and the setter rejects.
 */
export const useRailPin = (
	field: RailPinField
): [boolean, (next: boolean) => Promise<void>] => {
	const userDataContext = useContext(UserDataContext);
	const userData = userDataContext?.userData;
	const setUserData = userDataContext?.setUserData;

	const pinned = userData?.[field] !== false;

	useEffect(() => {
		sharedUserData = userData;
	}, [userData]);

	const update = useCallback(
		async (next: boolean) => {
			const current = sharedUserData ?? userData;
			const queue = queues.get(field) ?? {
				tail: Promise.resolve(),
				latest: null,
				pending: 0,
				confirmed: current?.[field]
			};
			if (queue.pending === 0) queue.confirmed = current?.[field];
			queues.set(field, queue);

			const request = Symbol(field);
			queue.latest = request;
			queue.pending += 1;
			if (current) {
				sharedUserData = { ...current, [field]: next };
				setUserData?.(sharedUserData);
			}

			// Nothing in flight: send at once; otherwise after the one before.
			const sent =
				queue.pending === 1
					? apiPatchUserData({ [field]: next })
					: queue.tail.then(() =>
							apiPatchUserData({ [field]: next })
						);
			queue.tail = sent.catch(() => undefined);
			try {
				await sent;
				queue.confirmed = next;
			} catch (error) {
				const latest = sharedUserData;
				if (queue.latest === request && latest) {
					sharedUserData = { ...latest, [field]: queue.confirmed };
					setUserData?.(sharedUserData);
				}
				throw error;
			} finally {
				queue.pending -= 1;
				if (queue.pending === 0) queues.delete(field);
			}
		},
		[field, setUserData, userData]
	);

	return [pinned, update];
};
