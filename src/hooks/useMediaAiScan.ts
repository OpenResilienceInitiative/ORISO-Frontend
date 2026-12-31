import { useContext } from 'react';
import { ActiveSessionContext } from '../globalState';
import type { TenantDataSettingsInterface } from '../globalState/interfaces/TenantDataInterface';
import { getMediaScannerAiUrl } from '../resources/scripts/runtimeConfig';
import {
	hasMediaAiScanFeature,
	type MediaChatType
} from '../utils/mediaUploadHelpers';
import { resolveConversationFeatureSettings } from '../utils/conversationFeatureSettings';
import {
	useConversationFeatureSettings,
	useConversationPolicyState
} from './useConversationFeatureSettings';

/**
 * Whether the AI image check applies in a room of the open conversation
 * (#2976, ADR-019).
 *
 * `loading` and `unavailable` mean nobody knows yet: the agency's answer is
 * missing, so the switch only *reads* as off. A picture must then be withheld,
 * never shown through the virus-only path. Where the check can not be on at
 * all — no AI path deployed and the Träger did not switch it on — the missing
 * answer changes nothing and the state is `off`.
 */
export interface MediaAiScan {
	state: 'on' | 'off' | 'loading' | 'unavailable';
	/** Asks the agency again; only there after a failed request. */
	retry?: () => void;
}

export const useMediaAiScan = (
	tenant: Partial<TenantDataSettingsInterface> | undefined,
	chatType: MediaChatType
): MediaAiScan => {
	const features = useConversationFeatureSettings(tenant);
	const policyState = useConversationPolicyState();
	const retry = useContext(ActiveSessionContext)?.agencyFeaturePolicy?.retry;
	if (policyState === 'ready') {
		return {
			state: hasMediaAiScanFeature(features, chatType) ? 'on' : 'off'
		};
	}
	const checkCanBeOn =
		Boolean(getMediaScannerAiUrl()) ||
		hasMediaAiScanFeature(
			resolveConversationFeatureSettings(tenant),
			chatType
		);
	return checkCanBeOn ? { state: policyState, retry } : { state: 'off' };
};
