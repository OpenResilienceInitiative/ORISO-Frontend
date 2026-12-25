import * as React from 'react';
import { useMemo } from 'react';
import { Skeleton } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { ParticipantAvatarStack } from '../message/ParticipantAvatarStack';
import { AVATAR_SIZES } from '../pseudonym/avatarSizes';
import { useGroupCardMembers } from '../../hooks/useGroupCardMembers';
import { groupCardParticipants } from './groupCardMemberParticipants';

const AVATAR = AVATAR_SIZES.message;
/** Shared with the supervision row's two faces (same width math). */
export const GROUP_CARD_OVERLAP = 24;
const OVERLAP = GROUP_CARD_OVERLAP;
const MAX_FACES = 3;

/** The "+N" badge overhangs the last face (`participantStack--badge`). */
const BADGE_OVERHANG = 8;

/** How wide the stack is: the card's text wraps around it. */
export const groupCardStackWidth = (count: number): number =>
	AVATAR +
	Math.max(0, Math.min(count, MAX_FACES) - 1) * (AVATAR - OVERLAP) +
	(count > MAX_FACES ? BADGE_OVERHANG : 0);

/** Group-only: counselling rooms retain their separate silent-membership rules. */
export const GroupCardParticipants = ({
	roomId,
	enabled
}: {
	roomId?: string;
	enabled: boolean;
}) => {
	const { t } = useTranslation();
	const { status, members } = useGroupCardMembers(roomId, enabled);
	const participants = useMemo(
		() => groupCardParticipants(members),
		[members]
	);
	if (!enabled) return null;
	if (status !== 'ready')
		return (
			<span
				data-cy="group-card-members-loading"
				role="status"
				aria-label={t(
					`groupCardParticipants.${status === 'error' ? 'unavailable' : 'loading'}`
				)}
			>
				<Skeleton
					variant="circular"
					width={AVATAR}
					height={AVATAR}
					animation={status === 'error' ? false : 'pulse'}
				/>
			</span>
		);
	if (!participants.length)
		return (
			<span
				data-cy="group-card-members-empty"
				role="status"
				aria-label={t('groupCardParticipants.empty')}
			/>
		);
	return (
		<ParticipantAvatarStack
			participants={participants}
			size={AVATAR}
			overlap={OVERLAP}
			maxVisible={MAX_FACES}
			// Frank, 1 Dec 2026: faces with a "+N" badge from the fourth person
			// on; the badge opens the list of the folded people.
			overflowStyle="badge"
			data-cy="group-card-participants"
		/>
	);
};
