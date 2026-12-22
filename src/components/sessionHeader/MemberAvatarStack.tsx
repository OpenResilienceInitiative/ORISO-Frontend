import type { GroupMemberAvatar } from '../../utils/groupMemberAvatar';
import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ParticipantAvatarStack } from '../message/ParticipantAvatarStack';
import {
	AVATAR_STACK_METRICS,
	AvatarStackMetrics,
	computeVisibleAvatarCount
} from './GroupChatHeader/memberActivity';

export interface StackMember extends GroupMemberAvatar {
	userId: string;
	username: string;
	displayName: string;
}

interface MemberAvatarStackProps {
	/** Participants, already ordered (latest-active first). */
	members: readonly StackMember[];
	/**
	 * Element whose width bounds the stack (e.g. the header title row). When
	 * omitted or before the first measurement the Figma cap applies.
	 */
	measureRef?: React.RefObject<HTMLElement | null>;
	/** Width in px of the measured element taken by siblings (icon, title). */
	reservedWidth?: number;
	metrics?: AvatarStackMetrics;
	/** Opens the member view when set (#107); the stack is then a link. */
	to?: string;
	/** Accessible name of that link, e.g. "Teilnehmende". */
	label?: string;
}

/**
 * Overlapping participant avatars with a "+N" badge for the members that do
 * not fit (#1193 Job 2; badge like the session-list card, Frank 1 Dec 2026). Layout only — ordering and live updates are the
 * caller's job (see GroupChatHeader).
 */
export const MemberAvatarStack: React.FC<MemberAvatarStackProps> = ({
	members,
	measureRef,
	reservedWidth = 0,
	metrics = AVATAR_STACK_METRICS,
	to,
	label
}) => {
	const [availableWidth, setAvailableWidth] = useState<number | null>(null);

	useEffect(() => {
		const element = measureRef?.current;
		if (!element || typeof ResizeObserver === 'undefined') {
			setAvailableWidth(null);
			return;
		}
		const update = () =>
			setAvailableWidth(Math.max(0, element.clientWidth - reservedWidth));
		update();
		const observer = new ResizeObserver(update);
		observer.observe(element);
		return () => observer.disconnect();
	}, [measureRef, reservedWidth]);

	const uniqueCount = new Set(
		members.map((member) => member.userId).filter(Boolean)
	).size;
	// The "+N" badge sits on the last face, so one face always stays.
	const visibleCount = useMemo(
		() =>
			Math.max(
				Math.min(uniqueCount, 1),
				computeVisibleAvatarCount(uniqueCount, availableWidth, metrics)
			),
		[uniqueCount, availableWidth, metrics]
	);
	const stack = (
		<ParticipantAvatarStack
			participants={[...members]}
			// Members arrive latest-active first (#1193); the default order
			// would move advice seekers to the front once roles are known.
			order="given"
			maxVisible={visibleCount}
			size={metrics.avatarSize}
			overlap={metrics.overlap}
			// Frank, 1 Dec 2026: the session-list card's stack in every
			// header — three faces, then a "+N" badge that lists the rest.
			overflowStyle="badge"
			className="sessionInfo__participants"
			data-cy="group-header-participants"
		/>
	);
	return to ? (
		<Link
			to={to}
			aria-label={label}
			className="sessionInfo__participantsLink"
			data-cy="group-header-participants-link"
		>
			{stack}
		</Link>
	) : (
		stack
	);
};
