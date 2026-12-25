import * as React from 'react';
import { UserAvatar } from '../message/UserAvatar';
import {
	COLLEAGUE_AVATAR_CLASS,
	avatarToneClass,
	colleagueAvatarOf,
	initialsOf,
	type ColleagueAvatarSource
} from './calendarAvatar';
import type { CalendarPersonAvatar as PersonAvatar } from './calendarModel';

export interface CalendarPersonAvatarProps {
	/** The name next to the avatar; the initials and tone of the fallback. */
	name: string;
	/** The person's real avatar, when the calendar knows it (FE#2325). */
	avatar?: PersonAvatar;
	/**
	 * US#1849: the person is this colleague, a counsellor. Their avatar is
	 * the motif they picked, else their initials on the Träger's brand
	 * circle, never an advice seeker's tone; `avatar` is then ignored.
	 */
	colleague?: ColleagueAvatarSource;
	/** A step of `AVATAR_SIZES`. */
	size: number;
	/** The place's own avatar class, e.g. `calEntry__avatar`. */
	className: string;
}

/**
 * A person in the calendar: the same avatar the conversation list shows for
 * them (the shared `UserAvatar`), or, without one, their initials in their
 * tone (calendarAvatar.ts), or on the brand circle for a colleague.
 * Decorative: the name is always written next to it, so it stays hidden
 * from assistive technology.
 */
export const CalendarPersonAvatar = ({
	name,
	avatar: personAvatar,
	colleague,
	size,
	className
}: CalendarPersonAvatarProps) => {
	const avatar = colleague ? colleagueAvatarOf(colleague) : personAvatar;
	return avatar ? (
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
			className={`${className} ${colleague ? COLLEAGUE_AVATAR_CLASS : avatarToneClass(name)}`}
			aria-hidden="true"
			data-testid={colleague ? 'calendar-colleague-avatar' : undefined}
			style={{
				width: size,
				height: size,
				fontSize: Math.max(8, Math.round(size * 0.36))
			}}
		>
			{initialsOf(name)}
		</span>
	);
};

/**
 * #2744: a colleague as every counsellor in ORISO: the motif they picked,
 * otherwise their initials on the Träger's brand circle.
 */
export const ColleagueAvatar = ({
	colleague,
	size,
	className
}: {
	colleague: ColleagueAvatarSource;
	size: number;
	className: string;
}) => (
	<CalendarPersonAvatar
		name={colleague.displayName}
		colleague={colleague}
		size={size}
		className={className}
	/>
);
