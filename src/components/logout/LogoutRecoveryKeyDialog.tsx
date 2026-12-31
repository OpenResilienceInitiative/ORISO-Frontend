import * as React from 'react';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { M3Dialog } from '../m3Dialog/M3Dialog';
import { RecoveryKeySaveStep } from '../profile/EncryptionSettings/RecoveryKeySaveStep';
import {
	registerLogoutRecoveryKeyHost,
	settleLogoutRecoveryKeyReview,
	useLogoutRecoveryKeyReview
} from '../../services/logoutRecoveryKeyReview';
import '../profile/EncryptionSettings/encryptionSettings.styles.scss';

/**
 * #1096 D5: logging out removes this device's only copy of the recovery key,
 * so it is shown once first. Closing the dialog keeps the person signed in.
 */
export const LogoutRecoveryKeyDialog = () => {
	const { t } = useTranslation();
	const recoveryKey = useLogoutRecoveryKeyReview();
	useEffect(() => registerLogoutRecoveryKeyHost(), []);

	if (!recoveryKey) return null;
	return (
		<M3Dialog
			title={t('logout.recoveryKey.title')}
			description={t('logout.recoveryKey.description')}
			width={480}
			closeLabel={t('logout.recoveryKey.stay')}
			onClose={() => settleLogoutRecoveryKeyReview(false)}
			className="encryptionSettings"
			data-testid="logout-recovery-key-dialog"
		>
			<RecoveryKeySaveStep
				recoveryKey={recoveryKey}
				onConfirm={() => settleLogoutRecoveryKeyReview(true)}
			/>
		</M3Dialog>
	);
};
