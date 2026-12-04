import {
	resolveCallFeatureGates,
	type CallFeatureSettings
} from '../../call/callFeatureGates';
import type { AgencyFormatSource } from '../formatAvailability';
import { DIRECT_LINK_MEDIA, DirectLinkMedium } from './directLink';

/**
 * "Direkteinladung erlauben" (TenantService#332, AgencyService#347): which
 * media a counsellor may hand out direct links for. The Träger's effective
 * value comes first; unset means allowed, as TenantService defaults it. A
 * Beratungsstelle can only restrict: its value is already effective (Träger
 * AND agency), and `null` adds no restriction. The backend checks again on
 * every create and every conversation start; this only hides the card.
 */
type DirectInviteFlag =
	| 'featureDirectInviteChatEnabled'
	| 'featureDirectInviteAudioEnabled'
	| 'featureDirectInviteVideoEnabled';

const FLAG: Record<DirectLinkMedium, DirectInviteFlag> = {
	CHAT: 'featureDirectInviteChatEnabled',
	AUDIO: 'featureDirectInviteAudioEnabled',
	VIDEO: 'featureDirectInviteVideoEnabled'
};

type Settings = Partial<Record<DirectInviteFlag, boolean | null>>;

/**
 * #2790: a direct-link call is a 1:1 call, and the server grants its medium
 * only when the Träger allows that call kind in 1:1 chats. A VIDEO link
 * with 1:1 video off ended in a call without any media.
 */
const callKindAllowed = (
	medium: DirectLinkMedium,
	settings: CallFeatureSettings | null | undefined
): boolean => {
	if (medium === 'CHAT') return true;
	const gates = resolveCallFeatureGates(settings ?? {}, 'oneOnOne');
	return medium === 'VIDEO' ? gates.video : gates.audio;
};

/**
 * The flags as effective values for the given media, e.g. to resolve a
 * tour's conditions against what the counsellor may really hand out.
 */
export const directInviteFlagsFor = (
	media: readonly DirectLinkMedium[]
): Record<DirectInviteFlag, boolean> =>
	// SAFETY: DIRECT_LINK_MEDIA covers every medium and FLAG maps each to
	// its flag, so every DirectInviteFlag key is present.
	Object.fromEntries(
		DIRECT_LINK_MEDIA.map((medium) => [
			FLAG[medium],
			media.includes(medium)
		])
	) as Record<DirectInviteFlag, boolean>;

export const getDirectLinkMedia = (
	tenant:
		| { settings?: (Settings & CallFeatureSettings) | null }
		| null
		| undefined,
	agencies: AgencyFormatSource[] = []
): DirectLinkMedium[] =>
	DIRECT_LINK_MEDIA.filter((medium) => {
		if (tenant?.settings?.[FLAG[medium]] === false) return false;
		if (!callKindAllowed(medium, tenant?.settings)) return false;
		// Without any known agency the Träger's answer stands.
		if (agencies.length === 0) return true;
		return agencies.some(
			(agency) =>
				// SAFETY: agency settings carry the same flag keys as the
				// Träger's Settings; a missing key reads as allowed.
				(agency.settings as Settings | null | undefined)?.[
					FLAG[medium]
				] !== false
		);
	});

/**
 * #2783: every Beratungsstelle of the counsellor that offers the topic. With
 * more than one the counsellor chooses; `agencyForTopic` alone picked the
 * first and put a Live-Chat invitation into another agency.
 */
export const agenciesForTopic = <
	A extends { id: number; topicIds?: number[] | null }
>(
	agencies: A[],
	topicId: number
): A[] => agencies.filter((agency) => agency.topicIds?.includes(topicId));

/**
 * The Beratungsstelle a link is made for: the one that offers the chosen
 * topic. The backend needs it only when the counsellor works for more than
 * one, and then the topic is what tells them apart.
 */
export const agencyForTopic = (
	agencies: { id: number; topicIds?: number[] | null }[],
	topicId: number
): number | undefined => {
	if (agencies.length <= 1) return undefined;
	return (
		agencies.find((agency) => agency.topicIds?.includes(topicId))?.id ??
		agencies[0]?.id
	);
};
