import type { Room } from 'matrix-js-sdk';

/**
 * State every Element Call room carries from its creation (CallManager
 * `createElementCallRoom`): the call id and the session room it belongs to.
 */
export const CALL_BINDING_STATE_EVENT = 'org.oriso.call.binding';

/**
 * A dedicated call room holds no conversation: its events are call identity,
 * reactions, encryption keys and ring notifications. Nothing in a chat, a
 * session list or the notification feed depends on them (#2860).
 */
export const isCallRoom = (
	room: Pick<Room, 'currentState'> | null | undefined
): boolean =>
	Boolean(room?.currentState?.getStateEvents?.(CALL_BINDING_STATE_EVENT, ''));
