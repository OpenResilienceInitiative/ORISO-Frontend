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

export const apiPutGroupChat = async (
	groupChatId: number | string,
	groupChatApi: string,
	query?: Record<string, string>
): Promise<any> => {
	const search = query ? `?${new URLSearchParams(query).toString()}` : '';
	const url = endpoints.groupChatBase + groupChatId + groupChatApi + search;

	return fetchData({
		url: url,
		method: FETCH_METHODS.PUT,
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
