import type { TFunction } from 'i18next';

/**
 * The tag an Interna (internal group) card carries where an asker card shows
 * its topic. Frank chose the Beratungsstelle (option A, 1 Dec 2026); B and C
 * stay here so switching is this one constant.
 *
 * - `agency`: "Springfield QA Dev Beratungsstelle"
 * - `creator`: "von Homer" / "Meine Gruppe"
 * - `agencyAndCreator`: two-part pill like "Schulden | 10965"
 */
export type InternalGroupTagSource = 'agency' | 'creator' | 'agencyAndCreator';

export const INTERNAL_GROUP_TAG_SOURCE: InternalGroupTagSource = 'agency';

export interface InternalGroupTagInput {
	/** `chat.assignedAgencies[].name` */
	agencyNames: string[];
	/** The counsellor who created the group (`consultant`). */
	creatorName: string;
	/** The signed-in counsellor created the group. */
	isMine: boolean;
}

export interface InternalGroupTag {
	label: string;
	/** Second half of a two-part pill. */
	detail?: string;
}

export const internalGroupTag = (
	{ agencyNames, creatorName, isMine }: InternalGroupTagInput,
	translate: TFunction,
	source: InternalGroupTagSource = INTERNAL_GROUP_TAG_SOURCE
): InternalGroupTag | null => {
	const agency = agencyNames.filter(Boolean).join(', ');
	const creator = isMine
		? translate('sessionList.item.internalGroup.mine')
		: creatorName
			? translate('sessionList.item.internalGroup.createdBy', {
					name: creatorName
				})
			: '';

	if (source === 'creator') return creator ? { label: creator } : null;
	if (!agency) return null;
	if (source === 'agency') return { label: agency };

	const detail = isMine
		? translate('sessionList.item.internalGroup.me')
		: creatorName;
	return detail ? { label: agency, detail } : { label: agency };
};
