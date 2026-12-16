import * as React from 'react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiDeleteTwoFactorAuth, FETCH_ERRORS } from '../../api';
import { useResponsive } from '../../hooks/useResponsive';
import { M3Dialog } from '../m3Dialog/M3Dialog';
import { AccountSetupField } from './accountSetupDialogChrome';
import { isOtpValid, normalizeOtp } from './twoFactorSetupFlow';
import {
	OTP_LENGTH,
	TWO_FACTOR_TYPES,
	TwoFactorType
} from './twoFactorAuthConstants';
import './twoFactorRemoveDialog.styles.scss';

interface TwoFactorRemoveDialogProps {
	/** The active factor. An app factor takes its code at once; e-mail sends one first. */
	type?: TwoFactorType;
	onRemoved: () => void;
	onCancel: () => void;
}

const errorKeyFor = (message: string) => {
	if (message === FETCH_ERRORS.BAD_REQUEST) {
		return 'twoFactorAuth.remove.error.rejected';
	}
	if (message === FETCH_ERRORS.TOO_MANY_REQUESTS) {
		return 'twoFactorAuth.remove.error.tooMany';
	}
	return 'twoFactorAuth.setupDialog.error.disable';
};

/**
 * Every way of removing two-factor login asks for the password and a code of
 * the active factor first, so a signed-in session alone cannot switch it off
 * (ORISO-Admin#940). Mount it only while it is needed: unmounting forgets
 * what was typed.
 */
export const TwoFactorRemoveDialog = ({
	type,
	onRemoved,
	onCancel
}: TwoFactorRemoveDialogProps) => {
	const { t: translate } = useTranslation();
	const { untilM } = useResponsive();
	const isEmail = type === TWO_FACTOR_TYPES.EMAIL;
	const [password, setPassword] = useState('');
	const [otp, setOtp] = useState('');
	const [isCodeSent, setIsCodeSent] = useState(false);
	const [errorKey, setErrorKey] = useState('');
	const [isBusy, setIsBusy] = useState(false);
	const asksForCode = !isEmail || isCodeSent;

	const submit = async (withCode: boolean) => {
		setIsBusy(true);
		setErrorKey('');
		try {
			const result = await apiDeleteTwoFactorAuth({
				password,
				otp: withCode ? otp : ''
			});
			if (result === 'removed') {
				onRemoved();
				return;
			}
			setIsCodeSent(true);
			setOtp('');
		} catch (error) {
			setErrorKey(
				errorKeyFor(error instanceof Error ? error.message : '')
			);
		} finally {
			setIsBusy(false);
		}
	};

	const cancel = () => {
		if (!isBusy) onCancel();
	};

	const errorMessage = errorKey ? translate(errorKey) : '';

	return (
		<M3Dialog
			data-testid="two-factor-remove-dialog"
			title={translate('twoFactorAuth.remove.title')}
			description={translate(
				!isEmail
					? 'twoFactorAuth.remove.copy.app'
					: isCodeSent
						? 'twoFactorAuth.remove.copy.emailSent'
						: 'twoFactorAuth.remove.copy.email'
			)}
			closable={false}
			fullScreen={untilM}
			onClose={cancel}
			actions={[
				{
					label: translate('profile.data.edit.button.cancel'),
					onClick: cancel,
					disabled: isBusy
				},
				{
					label: translate(
						asksForCode
							? 'twoFactorAuth.setupDialog.action.disable'
							: 'twoFactorAuth.remove.sendCode'
					),
					onClick: () => void submit(asksForCode),
					primary: true,
					busy: isBusy,
					disabled:
						isBusy || !password || (asksForCode && !isOtpValid(otp))
				}
			]}
		>
			<div className="twoFactorRemoveDialog__fields">
				<AccountSetupField
					autoComplete="current-password"
					errorMessage={asksForCode ? '' : errorMessage}
					id="two-factor-remove-password"
					label={translate('twoFactorAuth.remove.password')}
					name="two-factor-remove-password"
					onChange={(event) => {
						setPassword(event.target.value);
						setErrorKey('');
					}}
					type="password"
					value={password}
				/>
				{asksForCode && (
					<AccountSetupField
						autoComplete="one-time-code"
						errorMessage={errorMessage}
						id="two-factor-remove-otp"
						inputMode="numeric"
						label={translate(
							'twoFactorAuth.setupDialog.app.verify.input'
						)}
						maxLength={OTP_LENGTH}
						name="two-factor-remove-otp"
						onChange={(event) => {
							setOtp(normalizeOtp(event.target.value));
							setErrorKey('');
						}}
						pattern="[0-9]*"
						value={otp}
					/>
				)}
				{isCodeSent && (
					<button
						className="m3Dialog__action twoFactorRemoveDialog__resend"
						disabled={isBusy || !password}
						onClick={() => void submit(false)}
						type="button"
					>
						{translate(
							'twoFactorAuth.setupDialog.email.connect.resend'
						)}
					</button>
				)}
			</div>
		</M3Dialog>
	);
};
