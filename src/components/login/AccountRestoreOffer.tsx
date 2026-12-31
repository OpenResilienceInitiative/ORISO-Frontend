import * as React from 'react';
import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
	apiPostRestoreAccount,
	RestoreAccountOutcome
} from '../../api/apiPostRestoreAccount';
import { Button, BUTTON_TYPES, ButtonItem } from '../button/Button';
import { Text } from '../text/Text';

/** The texts of the offer; all below `login.warning.failed.accountRestore`. */
export const ACCOUNT_RESTORE_KEYS = {
	offer: 'login.warning.failed.accountRestore.offer',
	action: 'login.warning.failed.accountRestore.action',
	busy: 'login.warning.failed.accountRestore.busy',
	secondFactorRequired:
		'login.warning.failed.accountRestore.secondFactorRequired',
	rejected: 'login.warning.failed.accountRestore.rejected',
	tooManyAttempts: 'login.warning.failed.accountRestore.tooManyAttempts',
	unavailable: 'login.warning.failed.accountRestore.unavailable'
} as const;

type Refusal = Exclude<RestoreAccountOutcome, 'restored'>;

export interface AccountRestoreOfferProps {
	username: string;
	password: string;
	/** The code typed into the login form's field, if it is shown. */
	otp?: string;
	/** The login itself is busy; nothing can be started meanwhile. */
	disabled?: boolean;
	/** The login attempt that offered this restore still owns the form. */
	isCurrent?: () => boolean;
	/** The deletion is ended; the caller logs the person in. */
	onRestored: () => void;
	/** The account has a second factor; the caller shows its code field. */
	onSecondFactorRequired: () => void;
	/** For tests and stories. */
	restoreAccount?: typeof apiPostRestoreAccount;
}

/**
 * ORISO-Frontend#3064: shown under "this account was deleted" on the login
 * screen. An advice seeker who deleted their own account can take that back
 * here while the counsellor can still read the chats. The login is switched
 * off for a deleted account, so the server checks the user name and password
 * already typed into the form.
 *
 * The server does not say why it refuses (it must not reveal anything about
 * an account to someone who does not know its password), so the offer is
 * worded as a question and a refusal names both possible reasons.
 */
export const AccountRestoreOffer = ({
	username,
	password,
	otp,
	disabled = false,
	isCurrent = () => true,
	onRestored,
	onSecondFactorRequired,
	restoreAccount = apiPostRestoreAccount
}: AccountRestoreOfferProps) => {
	const { t: translate } = useTranslation();
	const [busy, setBusy] = useState(false);
	const [refusal, setRefusal] = useState<Refusal | null>(null);
	const mounted = useRef(false);
	useLayoutEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
		};
	}, []);

	const restore = () => {
		if (busy || disabled || !username || !password) return;
		setBusy(true);
		setRefusal(null);
		void restoreAccount(username, password, otp || undefined).then(
			(outcome) => {
				if (!mounted.current || !isCurrent()) return;
				setBusy(false);
				if (outcome === 'restored') {
					onRestored();
					return;
				}
				setRefusal(outcome);
				if (outcome === 'secondFactorRequired') {
					onSecondFactorRequired();
				}
			}
		);
	};

	const button: ButtonItem = {
		label: translate(ACCOUNT_RESTORE_KEYS.action),
		type: BUTTON_TYPES.SECONDARY
	};

	return (
		<div
			className="loginForm__accountRestore"
			data-cy="login-account-restore"
		>
			<Text
				text={translate(ACCOUNT_RESTORE_KEYS.offer)}
				type="infoSmall"
			/>
			<output aria-live="polite">
				{busy && (
					<Text
						text={translate(ACCOUNT_RESTORE_KEYS.busy)}
						type="infoSmall"
					/>
				)}
				{!busy && refusal && (
					<Text
						text={translate(ACCOUNT_RESTORE_KEYS[refusal])}
						type="infoSmall"
						className="loginForm__error"
					/>
				)}
			</output>
			<Button
				type="button"
				item={button}
				buttonHandle={restore}
				disabled={busy || disabled || !username || !password}
				testingAttribute="login-account-restore-action"
			/>
		</div>
	);
};
