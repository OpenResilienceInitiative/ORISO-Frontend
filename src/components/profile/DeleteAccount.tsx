import * as React from 'react';
import { useState } from 'react';
import { Box, Typography, useMediaQuery } from '@mui/material';
import { Button, ButtonItem, BUTTON_TYPES } from '../button/Button';
import { M3Dialog } from '../m3Dialog/M3Dialog';
import { OrisoTextField } from '../form/OrisoTextField';
import './deleteAccount.styles';
import { ReactComponent as TrashIcon } from '../../resources/img/icons/trash.svg';
import { ReactComponent as HourglassIcon } from '../../resources/img/icons/timeline-hourglass-top.svg';
import { apiDeleteAskerAccount, FETCH_ERRORS } from '../../api';
import { removeAllCookies } from '../sessionCookie/accessSessionCookie';
import { useTranslation } from 'react-i18next';
import { useAppConfig } from '../../hooks/useAppConfig';
import {
	captureMatrixAccountForDeletion,
	clearDeletedMatrixAccountStorage,
	isDeletedAccountSessionCurrent,
	type DeletedMatrixAccount
} from '../../services/matrixAccountStorage';
import { useAccountDeletionWindow } from '../sessionDeletion/useDeletionWindows';
import { errorSnackbarEntry } from '../m3Snackbar/errorSnackbarEntry';
import { appSnackbarStack } from '../m3Snackbar/snackbarStack';
import {
	deletionWindowPhrase,
	dueAtFrom,
	formatDeletionLongDay
} from '../sessionDeletion/deletionWindow';

// #2322: the same failure twice replaces the first pop-up.
export const DELETE_ACCOUNT_FAILED_ID = 'delete-account-failed';

/**
 * "Konto löschen" in "Mein Profil". The one place where an advice seeker
 * confirms a deletion with their password (Frank, ORISO-Frontend#2974): a
 * registered account always has one. The dialog names the window the server
 * keeps the chats readable for the counsellor (ADR-049 D1) and, once the
 * deletion runs, by when the account is gone. A wrong password marks the
 * field; any other failure closes the dialog and is reported with the app's
 * error pop-up (#2322).
 */
export const DeleteAccount = () => {
	const settings = useAppConfig();
	const { t: translate, i18n } = useTranslation();
	const phone = useMediaQuery('(max-width: 599.95px)');

	const [isOpen, setIsOpen] = useState<boolean>(false);
	const accountWindowMs = useAccountDeletionWindow(isOpen);
	// Nobody confirms before the dialog can say what the deletion does.
	const windowLoading = accountWindowMs === undefined;
	const [password, setPassword] = useState<string>('');
	const [deletion, setDeletion] = useState<{
		account: DeletedMatrixAccount;
		cleanupComplete: boolean;
		/** End of the read window, counted from the confirmation. */
		dueAt: string | null;
		/** The window is "immediately": no day to wait for. */
		immediate: boolean;
	} | null>(null);
	const [passwordWrong, setPasswordWrong] = useState(false);
	const [isRequestInProgress, setIsRequestInProgress] =
		useState<boolean>(false);

	const deleteAccountButton: ButtonItem = {
		label: translate('deleteAccount.button.label'),
		type: BUTTON_TYPES.SECONDARY
	};

	const finishLocalCleanup = async (
		account: DeletedMatrixAccount,
		dueAt: string | null,
		immediate: boolean
	) => {
		try {
			const cleanupComplete =
				await clearDeletedMatrixAccountStorage(account);
			setDeletion({ account, cleanupComplete, dueAt, immediate });
		} catch {
			setDeletion({
				account,
				cleanupComplete: false,
				dueAt,
				immediate
			});
		} finally {
			setIsRequestInProgress(false);
		}
	};

	const close = () => {
		if (isRequestInProgress) return;
		setIsOpen(false);
		setPasswordWrong(false);
	};

	const confirm = async () => {
		if (
			isRequestInProgress ||
			deletion ||
			password.length === 0 ||
			accountWindowMs === undefined
		)
			return;
		const account = captureMatrixAccountForDeletion();
		setIsRequestInProgress(true);
		setPasswordWrong(false);
		appSnackbarStack.dismiss(DELETE_ACCOUNT_FAILED_ID);
		try {
			await apiDeleteAskerAccount(password);
		} catch (error) {
			setIsRequestInProgress(false);
			if (
				error instanceof Error &&
				error.message === FETCH_ERRORS.BAD_REQUEST
			) {
				setPasswordWrong(true);
				return;
			}
			setIsOpen(false);
			setPassword('');
			appSnackbarStack.enqueue(
				errorSnackbarEntry({
					id: DELETE_ACCOUNT_FAILED_ID,
					title: translate(
						'sessionDeletion.deleteAccount.failedTitle'
					),
					text: translate('sessionDeletion.deleteAccount.failedText'),
					t: translate
				})
			);
			return;
		}
		setPassword('');
		await finishLocalCleanup(
			account,
			accountWindowMs === null
				? null
				: dueAtFrom(Date.now(), accountWindowMs),
			accountWindowMs === 0
		);
	};

	const retryCleanup = async () => {
		if (!deletion || isRequestInProgress) return;
		setIsRequestInProgress(true);
		await finishLocalCleanup(
			deletion.account,
			deletion.dueAt,
			deletion.immediate
		);
	};

	const toHome = () => {
		if (!deletion || isRequestInProgress) return;
		if (isDeletedAccountSessionCurrent(deletion.account))
			removeAllCookies();
		window.location.href = settings.urls.home;
	};

	let confirmationText: string;
	if (accountWindowMs === undefined || accountWindowMs === null) {
		confirmationText = translate(
			'sessionDeletion.deleteAccount.textUnknown'
		);
	} else if (accountWindowMs === 0) {
		confirmationText = translate('sessionDeletion.deleteAccount.textNow');
	} else {
		confirmationText = translate('sessionDeletion.deleteAccount.text', {
			window: deletionWindowPhrase(accountWindowMs, translate)
		});
	}

	const cleanupIncomplete = deletion?.cleanupComplete === false;
	const doneDay = formatDeletionLongDay(deletion?.dueAt, i18n?.language);
	let doneText = translate(
		'sessionDeletion.deleteAccount.doneTextUnknownWindow'
	);
	if (deletion?.immediate) {
		doneText = translate('sessionDeletion.deleteAccount.doneTextNow');
	} else if (doneDay) {
		doneText = translate('sessionDeletion.deleteAccount.doneText', {
			date: doneDay
		});
	}

	return (
		<>
			<div
				className="deleteAccount"
				data-tour-target="settings-delete-account"
			>
				<Button
					item={deleteAccountButton}
					buttonHandle={() => setIsOpen(true)}
				/>
			</div>
			{isOpen && !deletion && (
				<M3Dialog
					onClose={close}
					closeLabel={translate('app.close')}
					bottomSheet={phone}
					icon={<TrashIcon aria-hidden="true" focusable="false" />}
					title={translate('sessionDeletion.deleteAccount.title')}
					description={confirmationText}
					data-testid="delete-account-dialog"
					actions={[
						{
							label: translate(
								'sessionDeletion.deleteAccount.cancel'
							),
							onClick: close,
							disabled: isRequestInProgress
						},
						{
							label: translate(
								'sessionDeletion.deleteAccount.confirm'
							),
							onClick: () => void confirm(),
							primary: true,
							disabled:
								password.length === 0 ||
								isRequestInProgress ||
								windowLoading,
							busy: isRequestInProgress || windowLoading,
							testId: 'delete-account-confirm'
						}
					]}
				>
					<Box
						component="form"
						noValidate
						onSubmit={(event: React.FormEvent) => {
							event.preventDefault();
							void confirm();
						}}
					>
						<OrisoTextField
							label={translate(
								'sessionDeletion.deleteAccount.password'
							)}
							type="password"
							name="password"
							value={password}
							onChange={(event) => {
								setPassword(event.target.value);
								setPasswordWrong(false);
							}}
							autoComplete="current-password"
							fullWidth
							margin="normal"
							error={passwordWrong}
							helperText={
								passwordWrong
									? translate(
											'sessionDeletion.deleteAccount.passwordWrong'
										)
									: undefined
							}
						/>
						{/* Enter submits. */}
						<button
							type="submit"
							hidden
							aria-hidden
							tabIndex={-1}
						/>
					</Box>
				</M3Dialog>
			)}
			{isOpen && deletion && (
				<M3Dialog
					// Escape, backdrop or swipe must not lose the retry.
					onClose={() => {
						if (!cleanupIncomplete) toHome();
					}}
					closable={false}
					bottomSheet={phone}
					icon={
						<HourglassIcon aria-hidden="true" focusable="false" />
					}
					title={translate('sessionDeletion.deleteAccount.doneTitle')}
					description={doneText}
					data-testid="delete-account-done-dialog"
					actions={[
						...(cleanupIncomplete && deletion.account.userId
							? [
									{
										label: translate(
											'deleteAccount.successOverlay.retryCleanup'
										),
										onClick: () => void retryCleanup(),
										disabled: isRequestInProgress,
										busy: isRequestInProgress
									}
								]
							: []),
						{
							label: translate(
								'sessionDeletion.deleteAccount.toHome'
							),
							onClick: toHome,
							primary: true,
							disabled: isRequestInProgress,
							testId: 'delete-account-to-home'
						}
					]}
				>
					{cleanupIncomplete && (
						<Typography
							component="output"
							variant="body2"
							display="block"
						>
							{translate(
								'deleteAccount.successOverlay.cleanupIncomplete'
							)}
						</Typography>
					)}
				</M3Dialog>
			)}
		</>
	);
};
