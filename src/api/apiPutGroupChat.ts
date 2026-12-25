import { endpoints } from '../resources/scripts/endpoints';
import { fetchData, FETCH_METHODS, FETCH_ERRORS } from './fetchData';

export const GROUP_CHAT_API = {
	CREATE: 'new',
	CREATEV2: 'v2/new',
	JOIN: '/join',
	LEAVE: '/leave',
	START: '/start',
	STOP: '/stop',
	UPDATE: '/update',
	ASSIGN: '/assign'
};

/**
 * The request header that carries a self-help group's secret invite token
 * (ORISO-Frontend#1684). Never a query parameter: a request URL lands in
 * access logs.
 */
export const INVITE_TOKEN_HEADER = 'X-Invite-Token';

export const inviteTokenHeaders = (inviteToken?: string | null) =>
	inviteToken ? { [INVITE_TOKEN_HEADER]: inviteToken } : undefined;

export const apiPutGroupChat = async (
	groupChatId: number | string,
	groupChatApi: string,
	options?: { inviteToken?: string }
): Promise<any> => {
	const url = endpoints.groupChatBase + groupChatId + groupChatApi;

	return fetchData({
		url: url,
		method: FETCH_METHODS.PUT,
		headersData: inviteTokenHeaders(options?.inviteToken),
		responseHandling: [
			FETCH_ERRORS.CONFLICT,
			FETCH_ERRORS.CATCH_ALL,
			...(groupChatApi === GROUP_CHAT_API.JOIN
				? [
						FETCH_ERRORS.USER_BANNED_FROM_CHAT,
						FETCH_ERRORS.GROUP_ADMISSION_REQUIRED,
						FETCH_ERRORS.FORBIDDEN_WITHOUT_REASON
					]
				: []),
			...([
				GROUP_CHAT_API.START,
				GROUP_CHAT_API.JOIN,
				GROUP_CHAT_API.ASSIGN
			].includes(groupChatApi)
				? [FETCH_ERRORS.COUNSELLING_DPA_RESPONSE]
				: [])
		]
	});
};
