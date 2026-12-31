import {
	geometryOfAskerName,
	offeredFilesOfFigure,
	personsOfAskerName
} from '../../utils/anonName/setNames';
import * as React from 'react';
import { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
	AUTHORITIES,
	hasUserAuthority,
	NotificationsContext,
	NOTIFICATION_TYPE_ERROR,
	UserDataContext,
	useTenant
} from '../../globalState';
import { useUserMutate } from '../../hooks/useUserMutate';
import { useOwnAvatarUserId } from '../../hooks/useOwnAvatarUserId';
import {
	askerAvatarOf,
	askerNameOf,
	storedFileFor
} from '../../utils/askerName';
import {
	avatarIdOfFile,
	chosenAvatarOf,
	counsellorChoiceOf,
	counsellorMotifFilesOf,
	withOwnRetiredFile
} from '../../utils/avatarChoice';
import {
	activeAskerAvatarSet,
	activeCounsellorAvatarSet,
	avatarFilesOfSet
} from '../../utils/avatarSets';
import { AvatarPicker, INITIALS_TILE } from './AvatarPicker/AvatarPicker';
import { CounsellorAvatar } from '../message/CounsellorAvatar';
import { Text } from '../text/Text';

interface ProfileAvatarChoiceProps {
	/** The id the user's default avatar is derived from (as in the header). */
	avatarUserId?: string;
}

/**
 * The existing avatar grid inside General's role-specific data card (#1540, US#1240). Counsellors
 * pick initials (their default) or an Admin motif; advice seekers an animal,
 * where the first tile brings back the default derived from the user id.
 * Saves straight away.
 */
export const ProfileAvatarChoice = ({
	avatarUserId
}: ProfileAvatarChoiceProps = {}) => {
	const { t: translate } = useTranslation();
	const { userData } = useContext(UserDataContext);
	const { addNotification } = useContext(NotificationsContext);
	const ownAvatarUserId = useOwnAvatarUserId();
	const seed = avatarUserId ?? ownAvatarUserId;
	const isConsultant = hasUserAuthority(
		AUTHORITIES.CONSULTANT_DEFAULT,
		userData
	);
	// An advice seeker's default is the animal their username names (ADR
	// "One name for the advice seeker"); a counsellor's stays id-derived.
	const ownUsername = isConsultant ? undefined : userData?.userName;
	const derived = useMemo(
		() => askerAvatarOf({ seed, username: ownUsername }),
		[seed, ownUsername]
	);
	const askerColors = useMemo(
		() => ({ bg: derived.bg, iconColor: derived.iconColor }),
		[derived]
	);
	const choice = chosenAvatarOf(userData);
	// ORISO-Admin#1527: counsellors pick from the set the admin chose; a stored
	// motif outside it shows as initials until they pick again. A counsellor
	// who never chose already shows initials everywhere (Frank, 2026-12-01),
	// so the initials tile is their default and no derived animal is offered.
	// The set lives in a mirror outside React; subscribing to the tenant
	// re-renders the picker once the tenant resolves and the mirror holds its set.
	useTenant();
	const counsellorSet = activeCounsellorAvatarSet();
	// An advice seeker picks from the set the admin chose for them. Under
	// another set than the animals, the "Standard" tile (the animal the
	// User-ID names) stays only for someone who never picked, so the picture
	// they have now is still offered.
	// A colour + given name stays with the persons set, also while the tenant
	// briefly reads as animals: an animal saved for it would lose the colour.
	const askerSet = personsOfAskerName(askerNameOf(ownUsername))
		? 'persons'
		: activeAskerAvatarSet();
	// The stored pick as the views use it: for a colour + shape name only a
	// drawing of that shape (askerAvatarOf), else the named shape shows.
	const askerPick = isConsultant
		? undefined
		: storedFileFor(ownUsername, choice);
	const offersAskerDefault =
		askerSet === 'animals' || askerPick === undefined;
	// A colour + shape name decides the shape: only its drawings are offered,
	// since a stored drawing of another shape would not show (askerAvatarOf).
	const namedFigure = geometryOfAskerName(askerNameOf(ownUsername))?.figure;
	const askerFilesToPick = namedFigure
		? offeredFilesOfFigure(namedFigure.stem)
		: avatarFilesOfSet(askerSet);
	let saved: string | null = null;
	if (isConsultant) {
		const counsellorChoice = counsellorChoiceOf(choice, counsellorSet);
		saved =
			counsellorChoice.kind === 'motif'
				? counsellorChoice.file
				: INITIALS_TILE;
	} else if (askerPick !== undefined) {
		saved = askerPick;
	}
	// Shows the pick at once; the reloaded user data takes over afterwards.
	const [pending, setPending] = useState<string | null | undefined>();

	const onError = useCallback(() => {
		addNotification({
			notificationType: NOTIFICATION_TYPE_ERROR,
			title: translate('profile.notifications.error.title'),
			text: translate('profile.notifications.error.description')
		});
	}, [addNotification, translate]);
	const { mutate, loading } = useUserMutate({ onError });

	useEffect(() => {
		if (!loading) setPending(undefined);
	}, [loading, saved]);

	const choose = (selection: string | null) => {
		if (loading) return;
		setPending(selection);
		if (selection === INITIALS_TILE) {
			mutate({ avatarKind: 'INITIALS', avatarId: '' });
			return;
		}
		const avatarId = selection ? avatarIdOfFile(selection) : '';
		mutate(
			isConsultant && selection
				? { avatarKind: 'ICON', avatarId }
				: { avatarId }
		);
	};

	return (
		<div
			className="profile__avatarChoice"
			data-testid="profile-avatar-choice"
		>
			<Text text={translate('profile.avatar.label')} type="standard" />
			<AvatarPicker
				layout="grid"
				role={isConsultant ? 'consultant' : 'asker'}
				files={withOwnRetiredFile(
					isConsultant
						? counsellorMotifFilesOf(counsellorSet)
						: askerFilesToPick,
					saved
				)}
				value={pending !== undefined ? pending : saved}
				onChange={choose}
				label={translate('profile.avatar.label')}
				defaultTile={
					isConsultant || !offersAskerDefault
						? undefined
						: {
								avatar: derived,
								label: translate('profile.avatar.default'),
								selected:
									pending !== undefined
										? pending === null
										: askerPick === undefined
							}
				}
				initialsTile={
					isConsultant
						? {
								label: translate('profile.avatar.initials'),
								content: (
									<CounsellorAvatar
										choice={{ kind: 'initials' }}
										displayName={userData.displayName}
										firstName={userData.firstName}
										lastName={userData.lastName}
										username={userData.userName}
										size={52}
									/>
								)
							}
						: undefined
				}
				askerColors={isConsultant ? undefined : askerColors}
				disabled={loading}
			/>
		</div>
	);
};
