import * as React from 'react';
import { createContext, Dispatch, useReducer } from 'react';
import { ListItemInterface } from '../interfaces/SessionsDataInterface';
import {
	mergeEnquiryRows,
	mergeSessionRows,
	preserveQueuePresence
} from '../helpers/mergeSessionRows';
import { getChatItemForSession } from '../../components/session/sessionHelpers';

type SessionsDataContextInterface = {
	sessions: ListItemInterface[];
	ready: boolean;
	dispatch: Dispatch<ActionTypes>;
};

export const SessionsDataContext =
	createContext<SessionsDataContextInterface | null>(null);

const initialState: Omit<SessionsDataContextInterface, 'dispatch'> = {
	ready: false,
	sessions: []
};
export const SET_READY = 'SET_READY';
export const SET_SESSIONS = 'SET_SESSIONS';
export const TOUCH_SESSION_ROOM = 'TOUCH_SESSION_ROOM';
export const UPDATE_SESSIONS = 'UPDATE_SESSIONS';
export const APPEND_ENQUIRY_PAGE = 'APPEND_ENQUIRY_PAGE';
export const PATCH_ENQUIRY_ROOMS = 'PATCH_ENQUIRY_ROOMS';
export const REMOVE_ENQUIRY_ROOMS = 'REMOVE_ENQUIRY_ROOMS';
export const REMOVE_SESSIONS = 'REMOVE_SESSIONS';

type SetReadyType = {
	type: typeof SET_READY;
	ready: boolean;
};

type SetSessionsActionType = {
	type: typeof SET_SESSIONS;
	sessions: ListItemInterface[];
	ready?: boolean;
};

type TouchSessionRoomActionType = {
	type: typeof TOUCH_SESSION_ROOM;
	roomId: string;
	messageDate: number;
};

type UpdateSessionsActionType = {
	type:
		| typeof UPDATE_SESSIONS
		| typeof APPEND_ENQUIRY_PAGE
		| typeof REMOVE_ENQUIRY_ROOMS
		| typeof PATCH_ENQUIRY_ROOMS;
	sessions: ListItemInterface[];
	ready?: boolean;
};

type RemoveSessionsActionType = {
	type: typeof REMOVE_SESSIONS;
	ids: string[] | number[];
	/** Numeric IDs are local to either sessions (default) or group chats. */
	isGroup?: boolean;
	ready?: boolean;
};

type ActionTypes =
	| SetReadyType
	| SetSessionsActionType
	| TouchSessionRoomActionType
	| UpdateSessionsActionType
	| RemoveSessionsActionType;

function reducer(
	state: Omit<SessionsDataContextInterface, 'dispatch'>,
	action: ActionTypes
) {
	switch (action.type) {
		case SET_READY:
			return {
				ready: action.ready,
				sessions: state.sessions
			};
		case SET_SESSIONS:
			return {
				ready: action.ready ?? state.ready,
				sessions: action.sessions
			};
		case TOUCH_SESSION_ROOM: {
			const index = state.sessions.findIndex(
				(row) =>
					getChatItemForSession(row)?.matrixRoomId === action.roomId
			);
			if (index === -1) return state;
			const row = state.sessions[index];
			const { messageDate } = action;
			const sessions = state.sessions.slice();
			sessions[index] = row.chat
				? { ...row, chat: { ...row.chat, messageDate } }
				: { ...row, session: { ...row.session, messageDate } };
			return { ...state, sessions };
		}
		case APPEND_ENQUIRY_PAGE:
			return {
				ready: action.ready ?? state.ready,
				sessions: mergeEnquiryRows(state.sessions, action.sessions)
			};
		case REMOVE_ENQUIRY_ROOMS:
		case PATCH_ENQUIRY_ROOMS: {
			// A live refresh may have dropped or replaced individual rows while
			// this room batch was in flight. Only the list can add enquiries.
			const byRoom = new Map(
				action.sessions.map((row) => [row.session?.matrixRoomId, row])
			);
			return {
				...state,
				sessions: state.sessions.flatMap((current) => {
					const room = current.session?.matrixRoomId;
					const update = byRoom.get(room);
					if (
						!room ||
						current.session?.id == null ||
						update?.session?.id !== current.session.id
					) {
						return current;
					}
					if (action.type === REMOVE_ENQUIRY_ROOMS) return [];
					return preserveQueuePresence(current, update);
				})
			};
		}
		case UPDATE_SESSIONS:
			return {
				ready: action.ready ?? state.ready,
				sessions: mergeSessionRows(
					state.sessions,
					action.sessions ?? []
				)
			};
		case REMOVE_SESSIONS: {
			const ids = new Set<string | number>(action.ids);
			return {
				ready: action.ready ?? state.ready,
				sessions: state.sessions.filter((row) => {
					const item = getChatItemForSession(row);
					if (!item) return true;
					if (item.matrixRoomId && ids.has(item.matrixRoomId))
						return false;
					return !!row.chat !== !!action.isGroup || !ids.has(item.id);
				})
			};
		}
		default:
			throw new Error();
	}
}

export function SessionsDataProvider(props) {
	const [sessionsState, dispatch] = useReducer(reducer, initialState);

	return (
		<SessionsDataContext.Provider
			value={{
				sessions: sessionsState.sessions || [],
				ready: sessionsState.ready,
				dispatch
			}}
		>
			{props.children}
		</SessionsDataContext.Provider>
	);
}
