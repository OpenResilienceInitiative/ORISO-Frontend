import * as React from 'react';
import { UserAvatar } from '../message/UserAvatar';
import {
	COLLEAGUE_AVATAR_CLASS,
	avatarToneClass,
	colleagueAvatarOf,
	initialsOf
} from './calendarAvatar';
import type {
	CalendarPersonAvatar as PersonAvatar,
	Colleague
} from './calendarModel';

export interface CalendarPersonAvatarProps {
	/** The name next to the avatar; the initials and tone of the fallback. */
	name: string;
	/** The person's real avatar, when the calendar knows it (FE#2325). */
	avatar?: PersonAvatar;
	/** A step of `AVATAR_SIZES`. */
	size: number;
	/** The place's own avatar class, e.g. `calEntry__avatar`. */
	className: string;
	/**
	 * US#1849: a counsellor (a colleague) without a pick shows their
	 * initials on the Träger's brand circle, not in an advice seeker's tone.
	 */
	counsellor?: boolean;
}

/**
 * A person in the calendar: the same avatar the conversation list shows for
 * them (the shared `UserAvatar`), or, without one, their initials in their
 * tone (calendarAvatar.ts). Decorative: the name is always written next to
 * it, so it stays hidden from assistive technology.
 */
export const CalendarPersonAvatar = ({
	name,
	avatar,
	size,
	className,
	counsellor = false
}: CalendarPersonAvatarProps) =>
	avatar ? (
		<span
			className={`${className} calAvatar--user`}
			aria-hidden="true"
			data-testid="calendar-person-avatar"
		>
			<UserAvatar
				username={avatar.username}
				displayName={name}
				userId={avatar.userId}
				choice={avatar.choice}
				size={size}
				ring={false}
				outline={false}
			/>
		</span>
	) : (
		<span
			className={`${className} ${counsellor ? COLLEAGUE_AVATAR_CLASS : avatarToneClass(name)}`}
			aria-hidden="true"
			data-testid={counsellor ? 'calendar-colleague-avatar' : undefined}
			style={{
				width: size,
				height: size,
				fontSize: Math.max(8, Math.round(size * 0.36))
			}}
		>
			{initialsOf(name)}
		</span>
	);

/**
 * #2744: a colleague as every counsellor in ORISO: the motif they picked,
 * otherwise their initials on the Träger's brand circle.
 */
export const ColleagueAvatar = ({
	colleague,
	size,
	className
}: {
	colleague: Pick<
		Colleague,
		'id' | 'displayName' | 'secondaryLabel' | 'avatar'
	>;
	size: number;
	className: string;
}) => (
	<CalendarPersonAvatar
		name={colleague.displayName}
		avatar={colleagueAvatarOf(colleague)}
		size={size}
		className={className}
		counsellor
	/>
);
