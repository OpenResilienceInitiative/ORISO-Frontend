import type { ListItemInterface } from '../../globalState/interfaces/SessionsDataInterface';

/**
 * An internal group chat the way UserService lists it (`/users/sessions/room`
 * and the counsellor's session list): the chat, the technical session behind
 * it (`CreateChatFacade`), that session's owner `group-chat-system-<tenant>`
 * and the supervision marker every registered session gets, here empty
 * (`SessionMapper.toSupervisionDTO`). Only the fields forwarding reads or
 * the chat needs to open.
 */
export const listedInternalChat = (
	id: number,
	roomId: string,
	topic: string
): ListItemInterface =>
	// SAFETY: a subset of the real response; every field present has its
	// declared type (checked by the compiler), the absent ones are not read.
	({
		chat: {
			id,
			topic,
			matrixRoomId: roomId,
			conversationType: 'INTERNAL_GROUP',
			subscribed: true,
			active: true,
			moderators: []
		},
		session: {
			id: 1000 + id,
			matrixRoomId: roomId,
			conversationType: 'INTERNAL_GROUP',
			askerMatrixUserId: '@group-chat-system-2:matrix.example.org',
			registrationType: 'REGISTERED',
			teamSession: true,
			status: 2,
			supervision: {
				supervisedByMe: false,
				supervisorConsultantIds: [],
				supervisorDisplayNames: []
			}
		},
		user: { username: 'group-chat-system-2', sessionData: {} },
		consultant: { id: 'counsellor-1', username: 'counsellor1' }
	}) as ListItemInterface;
