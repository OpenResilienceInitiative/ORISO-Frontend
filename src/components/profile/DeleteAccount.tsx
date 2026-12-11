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
import { useDeletionWindows } from '../sessionDeletion/useDeletionWindows';
import {
	deletionWindowPhrase,
	dueAtFrom,
	formatDeletionLongDay
} from '../sessionDeletion/deletionWindow';

type Failure = 'password' | 'other' | null;

/**
 * "Konto löschen" in "Mein Profil". The one place where an advice seeker
 * confirms a deletion with their password (Frank, ORISO-Frontend#2974): a
 * registered account always has one. The dialog names the window the server
 * keeps the chats readable for the counsellor (ADR-049 D1) and, once the
 * deletion runs, by when the account is gone.
 */
export const DeleteAccount = () => {
	const settings = useAppConfig();
	const { t: translate, i18n } = useTranslation();
	const phone = useMediaQuery('(max-width: 599.95px)');
	const accountWindowMs = useDeletionWindows().account;

	const [isOpen, setIsOpen] = useState<boolean>(false);
	const [password, setPassword] = useState<string>('');
	const [deletion, setDeletion] = useState<{
		account: DeletedMatrixAccount;
		cleanupComplete: boolean;
		/** End of the read window, counted from the confirmation. */
		dueAt: string | null;
	} | null>(null);
	const [failure, setFailure] = useState<Failure>(null);
	const [isRequestInProgress, setIsRequestInProgress] =
		useState<boolean>(false);

	const deleteAccountButton: ButtonItem = {
		label: translate('deleteAccount.button.label'),
		type: BUTTON_TYPES.SECONDARY
	};

	const finishLocalCleanup = async (
		account: DeletedMatrixAccount,
		dueAt: string | null
	) => {
		try {
			const cleanupComplete =
				await clearDeletedMatrixAccountStorage(account);
			setDeletion({ account, cleanupComplete, dueAt });
		} catch {
			setDeletion({ account, cleanupComplete: false, dueAt });
		} finally {
			setIsRequestInProgress(false);
		}
	};

	const close = () => {
		if (isRequestInProgress) return;
		setIsOpen(false);
		setFailure(null);
	};

	const confirm = async () => {
		if (isRequestInProgress || deletion || password.length === 0) return;
		const account = captureMatrixAccountForDeletion();
		setIsRequestInProgress(true);
		setFailure(null);
		try {
			await apiDeleteAskerAccount(password);
		} catch (error) {
			setFailure(
				error instanceof Error &&
					error.message === FETCH_ERRORS.BAD_REQUEST
					? 'password'
					: 'other'
			);
			setIsRequestInProgress(false);
			return;
		}
		setPassword('');
		await finishLocalCleanup(
			account,
			accountWindowMs === null
				? null
				: dueAtFrom(Date.now(), accountWindowMs)
		);
	};

	const retryCleanup = async () => {
		if (!deletion || isRequestInProgress) return;
		setIsRequestInProgress(true);
		await finishLocalCleanup(deletion.account, deletion.dueAt);
	};

	const toHome = () => {
		if (!deletion || isRequestInProgress) return;
		if (isDeletedAccountSessionCurrent(deletion.account))
			removeAllCookies();
		window.location.href = settings.urls.home;
	};

	const period =
		accountWindowMs === null
			? translate('sessionDeletion.unknownWindow')
			: deletionWindowPhrase(accountWindowMs, translate);

	const cleanupIncomplete = deletion?.cleanupComplete === false;
	const doneDay = formatDeletionLongDay(deletion?.dueAt, i18n?.language);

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
					severity="error"
					icon={<TrashIcon aria-hidden="true" focusable="false" />}
					title={translate('sessionDeletion.deleteAccount.title')}
					description={translate(
						'sessionDeletion.deleteAccount.text',
						{ window: period }
					)}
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
								password.length === 0 || isRequestInProgress,
							busy: isRequestInProgress,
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
								setFailure(null);
							}}
							autoComplete="current-password"
							fullWidth
							margin="normal"
							error={failure === 'password'}
							helperText={
								failure === 'password'
									? translate(
											'sessionDeletion.deleteAccount.passwordWrong'
										)
									: undefined
							}
						/>
						{failure === 'other' && (
							<Typography
								role="alert"
								color="error"
								variant="body2"
							>
								{translate(
									'sessionDeletion.deleteAccount.failed'
								)}
							</Typography>
						)}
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
					onClose={toHome}
					closable={false}
					bottomSheet={phone}
					icon={
						<HourglassIcon aria-hidden="true" focusable="false" />
					}
					title={translate('sessionDeletion.deleteAccount.doneTitle')}
					description={
						doneDay
							? translate(
									'sessionDeletion.deleteAccount.doneText',
									{
										date: doneDay
									}
								)
							: translate(
									'sessionDeletion.deleteAccount.doneTextUnknownWindow'
								)
					}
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
