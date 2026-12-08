import * as React from 'react';
import { useContext, useEffect, useState } from 'react';
import { UserDataContext } from '../../globalState';
import { Button, ButtonItem, BUTTON_TYPES } from '../button/Button';
import { Headline } from '../headline/Headline';
import { Text } from '../text/Text';
import { ProfileValueRow } from './ProfileValueRow';
import { EditableData } from '../editableData/EditableData';
import { apiPutEmail, FETCH_ERRORS, X_REASON } from '../../api';
import { TWO_FACTOR_TYPES } from '../twoFactorAuth/twoFactorAuthConstants';
import { TwoFactorRemoveDialog } from '../twoFactorAuth/TwoFactorRemoveDialog';
import { Overlay, OVERLAY_FUNCTIONS } from '../overlay/Overlay';
import { useTranslation } from 'react-i18next';
import { useAppConfig } from '../../hooks/useAppConfig';
import { useOpenTwoFactorSettings } from '../../hooks/useOpenTwoFactorSettings';

export const ConsultantPrivateData = () => {
	const openTwoFactorSettings = useOpenTwoFactorSettings();
	const { t: translate } = useTranslation();
	const { userData, reloadUserData } = useContext(UserDataContext);
	const [isEditDisabled, setIsEditDisabled] = useState<boolean>(true);
	const [isSaveDisabled, setIsSaveDisabled] = useState<boolean>(true);
	const [isRequestInProgress, setIsRequestInProgress] =
		useState<boolean>(false);
	const [email, setEmail] = useState<string>();
	const [emailLabel, setEmailLabel] = useState<string>(
		translate('profile.data.email')
	);
	const [isEmailNotAvailable, setIsEmailNotAvailable] =
		useState<boolean>(false);
	const [overlayActive, setOverlayActive] = useState(false);
	const [isRemoveDialogOpen, setIsRemoveDialogOpen] = useState(false);

	const cancelEditButton: ButtonItem = {
		label: translate('profile.data.edit.button.cancel'),
		type: BUTTON_TYPES.LINK
	};

	const isEmail2faActive =
		userData.twoFactorAuth?.isActive &&
		userData.twoFactorAuth?.type === TWO_FACTOR_TYPES.EMAIL;

	const isEmailEditedAndEmail2faActive =
		userData.email !== email && isEmail2faActive;

	const settings = useAppConfig();
	const todaysDate = new Date();
	const isTwoFactorBinding =
		todaysDate >= settings.twofactor.dateTwoFactorObligatory;

	useEffect(() => {
		if (email) {
			setIsSaveDisabled(false);
		} else {
			setIsSaveDisabled(true);
		}
	}, [email]);

	const handleCancelEditButton = () => {
		setIsEditDisabled(true);
	};

	const saveEditButton: ButtonItem = {
		disabled: isSaveDisabled,
		label: translate('profile.data.edit.button.save'),
		type: BUTTON_TYPES.LINK
	};

	const handleSaveEditButton = () => {
		if (isEmailEditedAndEmail2faActive) {
			setOverlayActive(true);
		}
		if (!isRequestInProgress) {
			setIsRequestInProgress(true);
			apiPutEmail(email)
				.then(reloadUserData)
				.then(() => {
					setIsRequestInProgress(false);
					setIsEditDisabled(true);
					setEmailLabel(translate('profile.data.email'));
				})
				.catch((error: Response) => {
					const reason = error.headers?.get(FETCH_ERRORS.X_REASON);
					if (reason === X_REASON.EMAIL_NOT_AVAILABLE) {
						setIsEmailNotAvailable(true);
						setIsRequestInProgress(false);
					}
				});
		}
	};

	const handleEmailChange = (email) => {
		setEmailLabel(translate('profile.data.email'));
		setEmail(email);
		setIsEmailNotAvailable(false);
	};

	const emailOverlay = () => {
		return (
			<div className="profile__emailOverlay">
				<Headline
					text={translate(
						'twoFactorAuth.email.change.confirmOverlay.title'
					)}
					semanticLevel="2"
				/>

				<Text
					text={
						isTwoFactorBinding
							? translate(
									'twoFactorAuth.email.change.confirmOverlay.binding.copy.1'
								)
							: translate(
									'twoFactorAuth.email.change.confirmOverlay.copy.1'
								)
					}
					type="infoLargeStandard"
				/>
				<Text
					text={
						isTwoFactorBinding
							? translate(
									'twoFactorAuth.email.change.confirmOverlay.binding.copy.2'
								)
							: translate(
									'twoFactorAuth.email.change.confirmOverlay.copy.2'
								)
					}
					type="infoLargeStandard"
				/>
			</div>
		);
	};

	const handleOverlayAction = (buttonFunction: string) => {
		switch (buttonFunction) {
			case OVERLAY_FUNCTIONS.CLOSE:
				setOverlayActive(false);
				setIsEditDisabled(true);
				break;
			case OVERLAY_FUNCTIONS.CONFIRM_EDIT:
				if (isTwoFactorBinding) {
					openTwoFactorSettings({ isEditMode: true });
				} else {
					setOverlayActive(false);
					setIsRemoveDialogOpen(true);
				}
				break;
		}
	};

	return (
		<div>
			<div className="profile__content__title">
				<div className="flex flex--jc-sb">
					<Headline
						text={translate('profile.data.title.private')}
						semanticLevel="5"
					/>
				</div>
				<Text
					text={translate('profile.data.info.private')}
					type="standard"
					className="tertiary"
				/>
			</div>
			{/* #2558 B3: value rows with "Ändern" instead of the corner pencil. */}
			<ProfileValueRow
				label={translate('profile.data.userName')}
				value={userData.userName}
				testId="private-username-row"
			/>
			{isEditDisabled ? (
				<ProfileValueRow
					label={translate('profile.data.email')}
					value={userData.email}
					onEdit={() => setIsEditDisabled(false)}
					testId="private-email-row"
				/>
			) : (
				<EditableData
					label={emailLabel}
					type="email"
					initialValue={userData.email}
					isDisabled={false}
					onValueIsValid={handleEmailChange}
					isEmailAlreadyInUse={isEmailNotAvailable}
					onBeforeRemoveButtonClick={() =>
						isEmail2faActive && setOverlayActive(true)
					}
					onSingleFocus={() =>
						isEmail2faActive && setOverlayActive(true)
					}
				/>
			)}
			{!isEditDisabled && (
				<div className="editableData__buttonSet editableData__buttonSet--edit">
					<Button
						item={cancelEditButton}
						buttonHandle={handleCancelEditButton}
					/>
					<Button
						item={saveEditButton}
						buttonHandle={handleSaveEditButton}
					/>
				</div>
			)}
			{overlayActive && (
				<Overlay
					items={[
						{
							nestedComponent: emailOverlay(),
							buttonSet: [
								{
									type: BUTTON_TYPES.SECONDARY,
									function: OVERLAY_FUNCTIONS.CLOSE,
									label: translate(
										'twoFactorAuth.email.change.confirmOverlay.button.deny'
									)
								},
								{
									type: BUTTON_TYPES.PRIMARY,
									function: OVERLAY_FUNCTIONS.CONFIRM_EDIT,
									label: isTwoFactorBinding
										? translate(
												'twoFactorAuth.email.change.confirmOverlay.button.edit'
											)
										: translate(
												'twoFactorAuth.email.change.confirmOverlay.button.confirm'
											)
								}
							],
							handleOverlay: handleOverlayAction
						}
					]}
				/>
			)}
			{isRemoveDialogOpen && (
				<TwoFactorRemoveDialog
					type={userData.twoFactorAuth?.type}
					onCancel={() => {
						setIsRemoveDialogOpen(false);
						setIsEditDisabled(true);
					}}
					onRemoved={() => {
						setIsRemoveDialogOpen(false);
						void Promise.resolve(reloadUserData()).catch(
							() => undefined
						);
					}}
				/>
			)}
		</div>
	);
};
