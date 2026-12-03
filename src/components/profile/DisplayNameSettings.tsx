import * as React from 'react';
import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
	AUTHORITIES,
	hasUserAuthority,
	NotificationsContext,
	UserDataContext,
	NOTIFICATION_TYPE_ERROR
} from '../../globalState';
import { Button, ButtonItem, BUTTON_TYPES } from '../button/Button';
import { EditableData } from '../editableData/EditableData';
import { apiPatchUserData } from '../../api/apiPatchUserData';
import { Headline } from '../headline/Headline';
import { Text } from '../text/Text';
import { ProfileValueRow } from './ProfileValueRow';

interface DisplayNameSettingsProps {
	/**
	 * Inside the public-profile card (#2734): the card names the section, so
	 * only the value row (and its edit state) is rendered.
	 */
	embedded?: boolean;
}

/**
 * The counsellor's public display name (`displayName`, "Anzeigename"): the
 * name advice seekers see in the conversation. Not the same as the link name
 * (`publicSlug`) in the contact link.
 */
export const DisplayNameSettings = ({
	embedded = false
}: DisplayNameSettingsProps = {}) => {
	const { t: translate } = useTranslation();
	const { userData, reloadUserData } = useContext(UserDataContext);
	const { addNotification } = useContext(NotificationsContext);
	const [isEditEnabled, setIsEditEnabled] = useState(false);
	const [editedDisplayName, setEditedDisplayName] = useState('');
	const [initialDisplayName, setInitialDisplayName] = useState('');
	const saveInFlight = useRef(false);
	const [isSaving, setIsSaving] = useState(false);
	const cancelEditButton: ButtonItem = {
		label: translate('profile.data.edit.button.cancel'),
		type: BUTTON_TYPES.LINK
	};

	const saveEditButton: ButtonItem = {
		disabled: !editedDisplayName?.trim(),
		label: translate('profile.data.edit.button.save'),
		type: BUTTON_TYPES.LINK
	};

	const handleValidDisplayName = useCallback((displayName) => {
		setEditedDisplayName(displayName);
	}, []);

	const handleCancelEditButton = () => {
		const displayName = userData.displayName || userData.userName || '';
		setInitialDisplayName(displayName);
		setEditedDisplayName(displayName);
		setIsEditEnabled(false);
	};

	const handleSaveEditButton = () => {
		if (saveInFlight.current) {
			return;
		}
		saveInFlight.current = true;
		setIsSaving(true);
		apiPatchUserData({ displayName: editedDisplayName })
			.then(() => {
				reloadUserData().catch((error) => {
					/* console.log(error); */
				});
				setInitialDisplayName(editedDisplayName);
			})
			.catch((error) => {
				addNotification({
					notificationType: NOTIFICATION_TYPE_ERROR,
					title: translate('profile.notifications.error.title'),
					text: translate('profile.notifications.error.description'),
					closeable: true,
					timeout: 60000
				});
				// console.error('Error while patching consultant', error);
			})
			.finally(() => {
				saveInFlight.current = false;
				setIsSaving(false);
				setIsEditEnabled(false);
			});
	};

	useEffect(() => {
		if (isEditEnabled) {
			return;
		}

		const displayName = userData.displayName || userData.userName || '';
		setInitialDisplayName(displayName);
		setEditedDisplayName(displayName);
	}, [isEditEnabled, userData.displayName, userData.userName]);

	const isDisplayNameFeatureEnabled = hasUserAuthority(
		AUTHORITIES.CONSULTANT_DEFAULT,
		userData
	)
		? true
		: userData?.isDisplayNameEditable;

	return (
		<div className="displayNameSettings">
			{!embedded && (
				<div className="profile__content__title">
					<div className="flex flex--fd-row flex--jc-sb">
						<Headline
							text={translate('profile.data.displayName')}
							semanticLevel="3"
							styleLevel="5"
						/>
					</div>
					<Text
						text={translate(
							'profile.securityPrivacy.displayNameDescription'
						)}
						type="standard"
						className="tertiary"
					/>
				</div>
			)}
			{/* #2558 B3: value row with "Ändern" instead of the corner pencil. */}
			{!(isDisplayNameFeatureEnabled && isEditEnabled) && (
				<ProfileValueRow
					label={translate('profile.data.displayName')}
					value={initialDisplayName}
					onEdit={
						isDisplayNameFeatureEnabled
							? () => setIsEditEnabled(true)
							: undefined
					}
					testId="displayName-row"
				/>
			)}
			{isDisplayNameFeatureEnabled && isEditEnabled && (
				<EditableData
					label={translate('profile.data.displayName')}
					type="text"
					initialValue={initialDisplayName}
					isDisabled={isSaving}
					onValueIsValid={handleValidDisplayName}
				/>
			)}
			{isDisplayNameFeatureEnabled && isEditEnabled && (
				<div className="editableData__buttonSet editableData__buttonSet--edit">
					<Button
						item={cancelEditButton}
						disabled={isSaving}
						buttonHandle={handleCancelEditButton}
					/>
					<Button
						item={saveEditButton}
						disabled={isSaving}
						buttonHandle={handleSaveEditButton}
					/>
				</div>
			)}
		</div>
	);
};
