import * as React from 'react';
import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { UserDataContext } from '../../globalState';
import { Headline } from '../headline/Headline';
import { Switch } from '../Switch';
import { Text } from '../text/Text';
import { ProfileValueRow } from '../profile/ProfileValueRow';
import { useAppConfig } from '../../hooks/useAppConfig';
import { TwoFactorSetupDialog } from './TwoFactorSetupDialog';
import { TwoFactorRemoveDialog } from './TwoFactorRemoveDialog';
import { TWO_FACTOR_TYPES } from './twoFactorAuthConstants';
import { BackupKeyAfterTwoFactorDialog } from '../profile/EncryptionSettings/BackupKeyAfterTwoFactorDialog';
import './twoFactorAuth.styles';

export { OTP_LENGTH, TWO_FACTOR_TYPES } from './twoFactorAuthConstants';

export const TwoFactorAuth = () => {
	const { t: translate } = useTranslation();
	const location = useLocation();
	// v7 dropped the useLocation<T>() generic; cast the nav state back to a
	// known shape so these reads stay type-checked.
	const locationState = (location.state ?? {}) as {
		openTwoFactor?: boolean;
		showBackupKey?: boolean;
	};
	const { userData, reloadUserData } = useContext(UserDataContext);
	const settings = useAppConfig();
	const [isDialogOpen, setIsDialogOpen] = useState(false);
	const [isBackupKeyStepOpen, setIsBackupKeyStepOpen] = useState(false);
	const [isRemoveDialogOpen, setIsRemoveDialogOpen] = useState(false);
	const setupCompletedRef = useRef(false);
	const [isSwitchChecked, setIsSwitchChecked] = useState<boolean>(
		userData.twoFactorAuth.isActive
	);

	const isTwoFactorBinding =
		new Date() >= settings.twofactor.dateTwoFactorObligatory;
	const canDisable = userData.twoFactorAuth.isActive;

	useEffect(() => {
		if (locationState.openTwoFactor) {
			setIsDialogOpen(true);
		}
	}, [locationState.openTwoFactor]);

	useEffect(() => {
		setIsSwitchChecked(userData.twoFactorAuth.isActive);
	}, [userData.twoFactorAuth.isActive]);

	const closeDialog = useCallback(() => {
		setIsDialogOpen(false);
		setIsSwitchChecked(userData.twoFactorAuth.isActive);
		if (locationState.showBackupKey && setupCompletedRef.current) {
			setupCompletedRef.current = false;
			setIsBackupKeyStepOpen(true);
		}
	}, [locationState.showBackupKey, userData.twoFactorAuth.isActive]);

	const completeSetup = useCallback(async () => {
		await reloadUserData();
		setIsSwitchChecked(true);
		setupCompletedRef.current = true;
	}, [reloadUserData]);

	const abortSetup = useCallback(() => {
		setIsSwitchChecked(userData.twoFactorAuth.isActive);
	}, [userData.twoFactorAuth.isActive]);

	const closeBackupKeyStep = useCallback(
		() => setIsBackupKeyStepOpen(false),
		[]
	);

	/** The factor is already removed, after its password and code check. */
	const disableTwoFactorAuth = useCallback(async () => {
		setIsRemoveDialogOpen(false);
		setIsDialogOpen(false);
		setIsSwitchChecked(false);
		await Promise.resolve(reloadUserData()).catch(() => undefined);
	}, [reloadUserData]);

	const handleSwitchChange = () => {
		if (!isSwitchChecked) {
			setIsSwitchChecked(true);
			setIsDialogOpen(true);
			return;
		}

		// The switch stays on until the password and code are confirmed.
		setIsRemoveDialogOpen(true);
	};

	const handleEditButton = () => {
		setIsDialogOpen(true);
	};

	return (
		<div className="twoFactorAuth" data-tour-target="settings-2fa">
			<div className="profile__content__title">
				<div className="twoFactorAuth__head">
					<Headline
						text={translate('twoFactorAuth.title')}
						semanticLevel="5"
					/>
				</div>
				<Text
					className="tertiary"
					text={translate('twoFactorAuth.subtitle')}
					type="standard"
				/>
			</div>
			{!isTwoFactorBinding && (
				<div className="twoFactorAuth__switch">
					<Switch
						onChange={handleSwitchChange}
						checked={isSwitchChecked}
						aria-label={
							isSwitchChecked
								? translate('twoFactorAuth.switch.active.label')
								: translate(
										'twoFactorAuth.switch.deactive.label'
									)
						}
					/>
					<Text
						text={
							isSwitchChecked
								? translate('twoFactorAuth.switch.active.label')
								: translate(
										'twoFactorAuth.switch.deactive.label'
									)
						}
						type="standard"
					/>
				</div>
			)}
			{/* #2558 B3: the factor as a row with "Ändern" instead of a pencil. */}
			{(isTwoFactorBinding ||
				(isSwitchChecked && userData.twoFactorAuth.type)) && (
				<ProfileValueRow
					label={translate('twoFactorAuth.switch.type.label')}
					value={
						userData.twoFactorAuth.type
							? `${translate(
									`twoFactorAuth.switch.type.${userData.twoFactorAuth.type}`
								)}${
									userData.twoFactorAuth.type ===
									TWO_FACTOR_TYPES.EMAIL
										? ` (${userData.email})`
										: ''
								}`
							: ''
					}
					onEdit={isTwoFactorBinding ? handleEditButton : undefined}
					testId="twoFactor-row"
				/>
			)}
			<TwoFactorSetupDialog
				canClose
				canDisable={canDisable}
				currentType={userData.twoFactorAuth.type}
				email={userData.email}
				onClose={closeDialog}
				onDisable={disableTwoFactorAuth}
				onFactorRemoved={async () => {
					await reloadUserData();
				}}
				onSetupAborted={abortSetup}
				onSetupComplete={completeSetup}
				open={isDialogOpen}
				qrCode={userData.twoFactorAuth.qrCode}
				secret={userData.twoFactorAuth.secret}
			/>
			{isRemoveDialogOpen && (
				<TwoFactorRemoveDialog
					type={userData.twoFactorAuth.type}
					onCancel={() => setIsRemoveDialogOpen(false)}
					onRemoved={() => void disableTwoFactorAuth()}
				/>
			)}
			<BackupKeyAfterTwoFactorDialog
				open={isBackupKeyStepOpen}
				onClose={closeBackupKeyStep}
			/>
		</div>
	);
};
