import * as React from 'react';
import './UserAvatar.styles.scss';
import { useMemo } from 'react';
import { AVATAR_SIZES } from '../pseudonym/avatarSizes';
import { CounsellorAvatar } from './CounsellorAvatar';
import { useConsultantPicture } from './useConsultantPicture';
import { AnimalAvatar } from '../pseudonym/AnimalAvatar';
import { askerAvatarOf } from '../../utils/askerName';
import type { AvatarChoice } from '../../utils/avatarChoice';
import { formatMessagePersonName } from './messageNameUtils';

interface UserAvatarProps {
	username: string;
	displayName?: string;
	/** Person's name when displayName is a separate session caption. */
	avatarDisplayName?: string;
	firstName?: string;
	lastName?: string;
	userId: string;
	size?: string | number;
	/**
	 * Wraps the avatar in a white circle (per design, all user icons must have
	 * a white circle around them). Defaults to `true`. Pass `false` where the
	 * surrounding container already provides the white ring (e.g. chat messages).
	 */
	ring?: boolean;
	/** The animal circle's own grey outline; see `AnimalAvatar`. */
	outline?: boolean;
	/** Shared chat outline replaces the animal’s own outline and shadow. */
	chatOutline?: boolean;
	/** The avatar the user picked in their profile (#1240); default when absent. */
	choice?: AvatarChoice | null;
	/**
	 * The counsellor's account id when `userId` is something else (a Matrix id);
	 * their own picture (ORISO-UserService#1049) is looked up with it.
	 */
	pictureOwnerId?: string | null;
}

/**
 * The canonical saved choice renders consistently across profile and recipients.
 * Without a choice, the stable user id determines the animal and palette.
 */
export const UserAvatar: React.FC<UserAvatarProps> = ({
	username,
	displayName,
	avatarDisplayName,
	firstName,
	lastName,
	userId,
	size = AVATAR_SIZES.default,
	ring = true,
	outline = true,
	chatOutline = false,
	choice,
	pictureOwnerId
}) => {
	const resolvedName = formatMessagePersonName(
		avatarDisplayName ?? displayName,
		username,
		firstName,
		lastName
	);
	const avatarKey = userId || username || 'unknown';
	// Advice seekers have no picture: they pick animals. A named counsellor
	// account needs no saved choice; a bare id only counts with a staff one.
	const mayHavePicture =
		choice?.kind !== 'animal' && Boolean(pictureOwnerId || choice);
	const pictureUrl = useConsultantPicture(
		mayHavePicture ? (pictureOwnerId ?? userId) : null
	);
	const chosenFile = choice?.kind === 'animal' ? choice.file : undefined;
	// The animal of the pick, else the one the username names (one name,
	// ADR "One name for the advice seeker"), else the id-derived one.
	const avatar = useMemo(
		() =>
			askerAvatarOf({
				seed: avatarKey,
				username,
				choice: chosenFile ? { kind: 'animal', file: chosenFile } : null
			}),
		[avatarKey, chosenFile, username]
	);

	// Keep the overall footprint equal to `size` so existing fixed-size
	// containers don't shift; the white ring is created by shrinking the inner
	// avatar and padding the difference with a white circular background.
	const totalSize =
		(typeof size === 'number' ? size : parseInt(size, 10)) ||
		AVATAR_SIZES.default;
	const ringWidth = Math.max(3, Math.round(totalSize * 0.125));
	const innerSize = ring ? totalSize - ringWidth * 2 : totalSize;

	return (
		<span
			className={chatOutline ? 'chatAvatarOutline' : undefined}
			// Only a human-readable name may become the accessible name; technical
			// identifiers (anonymous matrix usernames) stay hidden from AT.
			role={resolvedName ? 'img' : undefined}
			aria-label={resolvedName || undefined}
			aria-hidden={resolvedName ? undefined : true}
			data-testid="user-avatar"
			data-picture-pending={pictureUrl === undefined || undefined}
			style={{
				display: 'inline-flex',
				alignItems: 'center',
				justifyContent: 'center',
				width: totalSize,
				height: totalSize,
				borderRadius: '50%',
				background: ring ? '#fff' : 'transparent',
				boxShadow: ring
					? '0 2px 8px 0 rgba(0, 0, 0, 0.10)'
					: chatOutline
						? undefined
						: 'none',
				boxSizing: 'border-box',
				flexShrink: 0,
				color:
					choice && choice.kind !== 'animal'
						? 'var(--m3-on-primary)'
						: undefined
			}}
		>
			{pictureUrl ? (
				<img
					data-testid="counsellor-picture"
					src={pictureUrl}
					// The wrapper carries the person's name.
					alt=""
					width={innerSize}
					height={innerSize}
					style={{ borderRadius: '50%', objectFit: 'cover' }}
				/>
			) : choice && choice.kind !== 'animal' ? (
				<CounsellorAvatar
					choice={choice}
					displayName={avatarDisplayName ?? displayName}
					firstName={firstName}
					lastName={lastName}
					username={username}
					size={innerSize}
				/>
			) : (
				<AnimalAvatar
					avatar={avatar}
					size={innerSize}
					outline={outline && !chatOutline}
				/>
			)}
		</span>
	);
};
