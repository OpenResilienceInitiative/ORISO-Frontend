import type { ExtendedSessionInterface } from '../globalState/helpers/stateHelpers';
import type { AddonRegistryContext } from './addonRegistryApi';

type AddonCase = Pick<ExtendedSessionInterface, 'isGroup' | 'item' | 'agency'>;

/**
 * What the AddonService decides for in an open conversation. A group chat (Interna, team chat)
 * names its chat id and, if known, its agency; its id is never sent as a session id. A
 * counselling session names its agency and session.
 */
export const addonCaseContext = (
	activeSession: AddonCase | null | undefined
): AddonRegistryContext => {
	const item = activeSession?.item;
	if (!item?.id) {
		return {};
	}
	if (activeSession.isGroup) {
		const agencyId =
			activeSession.agency?.id ?? item.assignedAgencies?.[0]?.id;
		return agencyId != null
			? { chatId: item.id, agencyId }
			: { chatId: item.id };
	}
	return { agencyId: item.agencyId, sessionId: item.id };
};

/** The counsellor's header-button slot for the open conversation. */
export const addonActionSlot = (
	isGroup: boolean | undefined
): 'consultant.chat' | 'consultant.session' =>
	isGroup ? 'consultant.chat' : 'consultant.session';

/** The counsellor's menu slot for the open conversation. */
export const addonMenuSlot = (
	isGroup: boolean | undefined
): 'consultant.chat-menu' | 'consultant.session-menu' =>
	isGroup ? 'consultant.chat-menu' : 'consultant.session-menu';
