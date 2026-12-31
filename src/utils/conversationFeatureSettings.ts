import { isPracticeId, isPracticeRoomId } from '../practice/practiceIds';
import type { TenantDataSettingsInterface } from '../globalState/interfaces/TenantDataInterface';
import type { AgencySettingsInterface } from '../globalState/interfaces/UserDataInterface';
import {
	CONVERSATION_FEATURE_KEYS,
	type ConversationFeatureSettings
} from '../globalState/interfaces/ConversationFeatureSettings';

/** Invalid wire entries are not authority, even when their value happens to be true. */
export const readConversationPolicyValue = (
	policy: unknown
): boolean | undefined => {
	if (
		!policy ||
		typeof policy !== 'object' ||
		!('value' in policy) ||
		!('mode' in policy)
	)
		return undefined;
	return typeof policy.value === 'boolean' &&
		(policy.mode === 'ENFORCED' || policy.mode === 'SUGGESTED')
		? policy.value
		: undefined;
};

/**
 * Keys whose absence from a present policy map means "on" — UserService treats
 * an unset team-discussion policy as enabled (FE#2491), so only an explicit
 * false may hide it. Everything else stays fail-closed.
 */
export const UNSET_MEANS_ON_POLICY_KEYS: ReadonlySet<string> = new Set([
	'featureTeamDiscussionEnabled'
]);

const AI_IMAGE_CHECK_CHAT_TYPE_KEYS = CONVERSATION_FEATURE_KEYS.filter(
	(key) =>
		key.startsWith('featureMediaAiScan') &&
		key !== 'featureMediaAiScanEnabled'
);

/**
 * #2976, ADR-019: the AI image check is off until an admin decides otherwise,
 * per chat type. TenantService used to answer "on, suggested" for the whole
 * family without anybody having chosen it, and the Admin panel saved that
 * answer back into Träger rows — so neither the value nor `inherited` tells a
 * choice from the old default. The family switch does: the Admin panel offers
 * no control for it, so "on, suggested" there can only be the old default.
 * An enforced "off" on the family switch blocks every chat type.
 */
const isAiImageCheckUndecidedOrBlocked = (
	policies: AgencySettingsInterface['permissionPolicies'] | null | undefined,
	familySwitch: boolean | undefined
): boolean => {
	if (policies == null) return familySwitch === true;
	const policy = policies.featureMediaAiScanEnabled;
	const value = readConversationPolicyValue(policy);
	return (
		(value === true && policy.mode === 'SUGGESTED') ||
		(value === false && policy.mode === 'ENFORCED')
	);
};

/** Agency policy values are already resolved by the server; never AND them with the parent again. */
export const resolveConversationFeatureSettings = (
	tenant: Partial<TenantDataSettingsInterface> | undefined,
	agency?: AgencySettingsInterface | null
): Partial<TenantDataSettingsInterface> & ConversationFeatureSettings => {
	const result: Partial<TenantDataSettingsInterface> &
		ConversationFeatureSettings = { ...tenant };
	for (const key of CONVERSATION_FEATURE_KEYS) {
		if (agency?.permissionPolicies != null) {
			// A present canonical map cannot silently fall back to raw values.
			const hasPolicy = Object.prototype.hasOwnProperty.call(
				agency.permissionPolicies,
				key
			);
			if (!hasPolicy && UNSET_MEANS_ON_POLICY_KEYS.has(key)) {
				// Unset follows the backend default (on) unless the tenant said no.
				result[key] = result[key] === false ? false : true;
				continue;
			}
			const policy = hasPolicy
				? agency.permissionPolicies[key]
				: undefined;
			result[key] = readConversationPolicyValue(policy) ?? false;
		} else {
			// Legacy flat responses were restrictions, never permission to lift a parent cap.
			const own = agency?.[key];
			if (key === 'featureMultipleSupervisorsEnabled') {
				result[key] = tenant?.[key] === true && own === true;
				continue;
			}
			if (result[key] === false || own === false) result[key] = false;
			else if (own === true) result[key] = true;
		}
	}
	if (
		isAiImageCheckUndecidedOrBlocked(
			agency?.permissionPolicies,
			result.featureMediaAiScanEnabled
		)
	) {
		for (const key of AI_IMAGE_CHECK_CHAT_TYPE_KEYS) result[key] = false;
	}
	return result;
};

/** Stored group ownership is exactly one ChatAgency relation, exposed as assignedAgencies. */
export const resolveConversationAgencyId = (
	item:
		| {
				agencyId?: number;
				matrixRoomId?: string;
				assignedAgencies?: ReadonlyArray<{ id?: number }>;
		  }
		| undefined
): number | undefined => {
	// Reserved practice IDs are valid only inside a reserved practice room.
	// They still require a matching response from the sandbox's fake REST API.
	const validId = (id: number | undefined) =>
		Number.isSafeInteger(id) &&
		(id > 0 || (isPracticeRoomId(item?.matrixRoomId) && isPracticeId(id)));
	if (validId(item?.agencyId)) return item.agencyId;
	const assignments = item?.assignedAgencies;
	if (assignments?.length !== 1) return undefined;
	const id = assignments[0]?.id;
	return validId(id) ? id : undefined;
};

/** Supervision for one chat: master switch plus the anonymous / 1:1 restriction. */
export const isSupervisionEnabledForChat = (
	features: Partial<TenantDataSettingsInterface> | undefined,
	isAnonymousChat: boolean
): boolean =>
	features?.featureSupervisionEnabled !== false &&
	(isAnonymousChat
		? features?.featureSupervisionAnonymousChatsEnabled !== false
		: features?.featureSupervisionOneOnOneChatsEnabled !== false);

/**
 * FE#2491: the team chat of an open enquiry, read like supervision — the
 * effective platform -> Träger -> Beratungsstelle value. Off on any level
 * means no team-chat entry for that enquiry.
 */
export const isTeamDiscussionEnabled = (
	features: Partial<TenantDataSettingsInterface> | undefined
): boolean => features?.featureTeamDiscussionEnabled !== false;

/**
 * FE#2491: whether the team chat stays switchable after accept. Only
 * effective with the master on; off (the default) keeps ADR-016 — archived
 * read-only at accept.
 */
export const isTeamDiscussionAfterAcceptEnabled = (
	features: Partial<TenantDataSettingsInterface> | undefined
): boolean =>
	isTeamDiscussionEnabled(features) &&
	features?.featureTeamDiscussionAfterAcceptEnabled === true;
