import { reauthenticateRecovery } from '../../../services/reauthenticateRecovery';
import { hasPasswordRecoveryEvidence } from '../../../services/matrixPasswordRecoveryService';
import {
	passwordRecoveryEnrollmentErrorKey,
	sealRecoveryKeyUnderPassword
} from '../../../services/passwordRecoveryEnrollment';
import { getChatRecoveryPolicy } from '../../../services/chatRecoveryPolicy';
import { UserDataContext } from '../../../globalState';
import {
	dismissRecoveryReminder,
	useRecoveryRuntimeStatus,
	subscribeRecoveryState
} from '../../../services/recoveryReminderState';
import { logout } from '../../logout/logout';
import * as React from 'react';
import {
	useCallback,
	useContext,
	useEffect,
	useRef,
	useState,
	useSyncExternalStore
} from 'react';
import { useTranslation } from 'react-i18next';
import type { MatrixClient } from 'matrix-js-sdk';
import { Headline } from '../../headline/Headline';
import { Text } from '../../text/Text';
import { Button, BUTTON_TYPES } from '../../button/Button';
import { InputField, InputFieldItem } from '../../inputField/InputField';
import { OrisoTextField } from '../../form/OrisoTextField';
import { getMatrixClientService } from '../../../services/matrixClientRegistry';
import {
	getDraftAuthSessionIdentity,
	getDraftCryptographyForWindow,
	subscribeDraftCryptographyForWindow
} from '../../../services/draftCryptographyWindow';
import {
	EncryptionSetupStatus,
	getEncryptionStatus,
	setUpRecovery,
	recoverWithKey,
	resetCryptoIdentity,
	InvalidRecoveryKeyError,
	RecoverySetupPhase,
	RecoverySetupPhaseError
} from '../../../services/matrixKeyBackupService';
import {
	clearPendingRecoveryKey,
	loadPendingRecoveryKey,
	RecoverySetupBusyError,
	savePendingRecoveryKey,
	withRecoverySetupLock
} from '../../../services/pendingRecoveryKeyStore';
import './encryptionSettings.styles.scss';
import {
	EncryptionClientReadinessError,
	EncryptionClientReadinessStage,
	executeWithReadyEncryptionClient,
	resolveReadyEncryptionClient
} from './encryptionClient';
import { RecoveryKeySaveStep } from './RecoveryKeySaveStep';
import { RecoveryKeyField } from './RecoveryKeyField';
import { StalePasswordRecovery } from './StalePasswordRecovery';

/**
 * #437 Key backup + recovery UX — profile "Sicherheit" panel.
 *
 * UX pattern adapted from element-web's Encryption settings tab (v1.11.91+,
 * AGPL — reimplemented on ORISO primitives, no source copied); the crypto
 * itself is matrix-js-sdk (Apache-2.0) via matrixKeyBackupService.
 *
 * States: loading → not set up (setup flow with one-time key display) →
 * healthy (change key / reset identity) → out of sync (recovery-key repair).
 */

type PanelPhase =
	| 'loading'
	| 'unavailable'
	| 'notSetUp'
	| 'showKey'
	| 'healthy'
	| 'outOfSync'
	| 'resetConfirm';

export type EncryptionSettingsPanelProps = {
	/** Hide the standalone heading when the recovery group already labels the card. */
	showHeading?: boolean;
	/** Storybook/tests: inject a client instead of the singleton service. */
	clientOverride?: MatrixClient | null;
	/** Storybook: start in a fixed phase instead of probing the client. */
	initialStatusOverride?: EncryptionSetupStatus | null;
	/**
	 * #2558: with the history sealed under the sign-in password there is
	 * nothing to do here while everything works. The panel reports whether
	 * the person has to act (enrol, repair, sign in again, an error), so the
	 * settings page can leave the card out otherwise.
	 */
	onNeedsAttentionChange?: (needsAttention: boolean) => void;
};

export const EncryptionSettingsPanel = ({
	clientOverride,
	initialStatusOverride,
	showHeading = true,
	onNeedsAttentionChange
}: EncryptionSettingsPanelProps = {}) => {
	const enrollmentForm = useRef<HTMLFormElement>(null);
	const { t } = useTranslation();
	const userData = useContext(UserDataContext)?.userData;
	const passwordMode = userData?.chatRecoveryMode === 'LOGIN_PASSWORD';
	const [phase, setPhase] = useState<PanelPhase>('loading');
	const [status, setStatus] = useState<EncryptionSetupStatus | null>(
		initialStatusOverride ?? null
	);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [setupFailurePhase, setSetupFailurePhase] = useState<
		RecoverySetupPhase | EncryptionClientReadinessStage | 'unknown' | null
	>(null);
	const [recoveryKeyToShow, setRecoveryKeyToShow] = useState<string | null>(
		null
	);
	const [recoveryInput, setRecoveryInput] = useState('');
	const [recoveredCount, setRecoveredCount] = useState<number | null>(null);
	const [userId, setUserId] = useState<string | null>(null);
	const [keyFromSilentSetup, setKeyFromSilentSetup] = useState(false);
	const [loginPassword, setLoginPassword] = useState('');
	const [confirmLoginPassword, setConfirmLoginPassword] = useState('');
	const [recoveryOtp, setRecoveryOtp] = useState('');
	/* The recovery key typed in to seal it under the password, when this
	   device holds no parked copy of it. */
	const [enrollmentKey, setEnrollmentKey] = useState('');
	/* `true` only once the server confirmed no password envelope exists at
	   all — then "set up" is the honest state, not "will be checked". */
	const [passwordEnvelopeMissing, setPasswordEnvelopeMissing] =
		useState(false);
	/* #2558: the status check itself failed (not "no encryption here"),
	   so a password-sealed account still shows the "unavailable" notice. */
	const [statusProbeFailed, setStatusProbeFailed] = useState(false);
	const passwordMismatch =
		confirmLoginPassword.length > 0 &&
		loginPassword !== confirmLoginPassword;
	const passwordStatus = useRecoveryRuntimeStatus(userId ?? '');
	const draftOwner = useSyncExternalStore(
		subscribeDraftCryptographyForWindow,
		getDraftAuthSessionIdentity,
		() => null
	);
	const draftCryptography = useSyncExternalStore(
		subscribeDraftCryptographyForWindow,
		getDraftCryptographyForWindow,
		() => null
	);
	const canOfferPasswordRecovery = ![
		'idle',
		'pending',
		'busy',
		'ready'
	].includes(passwordStatus);
	/* Recovery works on this device but nothing is sealed under the password:
	   enrolment takes the recovery key the person already holds. Without
	   this, only a freshly generated key opened the form (#1917). */
	const offerExistingKeyEnrollment =
		passwordMode &&
		passwordEnvelopeMissing &&
		canOfferPasswordRecovery &&
		phase === 'healthy' &&
		!recoveryKeyToShow;

	/* The sign-in password opened none of the existing password copies: it
	   was changed outside this app (Admin "Mein Konto", forgot-password, a
	   setup link), and the history is still sealed under the previous one.
	   Offer the ways back to a seal under the current password (#1931). */
	const offerStaleEnvelopeRepair =
		passwordMode &&
		!!userId &&
		passwordStatus === 'needs-recovery-key' &&
		!passwordEnvelopeMissing &&
		(phase === 'healthy' || phase === 'outOfSync') &&
		!recoveryKeyToShow;

	/* #2558: nothing to act on = healthy (or no encryption at all), no
	   error, no key to save, no enrolment, repair or new sign-in. */
	const needsAttention =
		!!error ||
		!!recoveryKeyToShow ||
		offerExistingKeyEnrollment ||
		offerStaleEnvelopeRepair ||
		(passwordMode && canOfferPasswordRecovery) ||
		(!!draftOwner && !draftCryptography) ||
		statusProbeFailed ||
		!['loading', 'healthy', 'unavailable'].includes(phase);
	useEffect(() => {
		onNeedsAttentionChange?.(needsAttention);
	}, [needsAttention, onNeedsAttentionChange]);

	const getReadyClient = useCallback(
		(): Promise<MatrixClient | null> =>
			resolveReadyEncryptionClient(
				clientOverride,
				getMatrixClientService()
			),
		[clientOverride]
	);

	const phaseForStatus = (s: EncryptionSetupStatus): PanelPhase => {
		if (s.keyStorageOutOfSync) {
			return 'outOfSync';
		}
		return s.secretStorageReady ? 'healthy' : 'notSetUp';
	};

	const refreshStatus = useCallback(async () => {
		setStatusProbeFailed(false);
		try {
			const client = await getReadyClient();
			if (!client) {
				setPhase('unavailable');
				return;
			}
			const nextStatus = await getEncryptionStatus(client);
			setStatus(nextStatus);

			const currentUserId = client.getUserId();
			setUserId(currentUserId);
			setPasswordEnvelopeMissing(
				passwordMode &&
					(await hasPasswordRecoveryEvidence(client).then(
						(evidence) => !evidence,
						() => false
					))
			);
			const pendingKey = currentUserId
				? await loadPendingRecoveryKey(currentUserId)
				: null;
			// The background setup had no dialog to show the key in, so this
			// panel is where the user finally gets to see and save it.
			if (pendingKey && !nextStatus.keyStorageOutOfSync) {
				setRecoveryKeyToShow(pendingKey);
				setKeyFromSilentSetup(true);
				setPhase('showKey');
				return;
			}

			setPhase(phaseForStatus(nextStatus));
		} catch (setupError) {
			console.warn(
				'Matrix recovery setup failed at phase',
				setupError instanceof RecoverySetupPhaseError
					? setupError.phase
					: 'unknown'
			);
			setStatusProbeFailed(true);
			setPhase('unavailable');
		}
	}, [getReadyClient, passwordMode]);

	useEffect(() => {
		if (initialStatusOverride) {
			setPhase(phaseForStatus(initialStatusOverride));
			return;
		}
		void refreshStatus();
	}, [refreshStatus, initialStatusOverride]);

	useEffect(
		() =>
			subscribeRecoveryState(() => {
				void refreshStatus();
			}),
		[refreshStatus]
	);

	const onSetUp = useCallback(async () => {
		setBusy(true);
		setError(null);
		setSetupFailurePhase(null);
		try {
			const runSetup = () =>
				executeWithReadyEncryptionClient(
					clientOverride,
					getMatrixClientService(),
					setUpRecovery
				);
			// Same cross-tab lock the background bootstrap takes: two setups
			// at once would produce two backup versions and one dead key.
			const encodedKey = userId
				? await withRecoverySetupLock(userId, runSetup)
				: await runSetup();
			if (!encodedKey) {
				setPhase('unavailable');
				return;
			}
			// Park it too: a reload before the confirmation must not lose the
			// only copy of a key the server cannot hand out again.
			if (userId) {
				savePendingRecoveryKey(userId, encodedKey);
			}
			setRecoveryKeyToShow(encodedKey);
			setKeyFromSilentSetup(false);
			setPhase('showKey');
		} catch (setupError) {
			if (setupError instanceof RecoverySetupBusyError) {
				setError(t('profile.encryption.setup.busy'));
				return;
			}
			setSetupFailurePhase(
				setupError instanceof RecoverySetupPhaseError
					? setupError.phase
					: setupError instanceof EncryptionClientReadinessError
						? setupError.stage
						: 'unknown'
			);
			setError(t('profile.encryption.setup.error'));
		} finally {
			setBusy(false);
		}
	}, [clientOverride, t, userId]);

	const onConfirmKeyStored = useCallback(() => {
		// One-time display: drop the key from memory and from the parking spot
		// the moment the user confirms it is stored safely.
		if (userId) {
			clearPendingRecoveryKey(userId);
			dismissRecoveryReminder(userId);
		}
		setRecoveryKeyToShow(null);
		setKeyFromSilentSetup(false);
		void refreshStatus();
	}, [refreshStatus, userId]);

	const onRecover = useCallback(async () => {
		if (!recoveryInput.trim()) {
			return;
		}
		setBusy(true);
		setError(null);
		setSetupFailurePhase(null);
		try {
			const result = await executeWithReadyEncryptionClient(
				clientOverride,
				getMatrixClientService(),
				async (client) => {
					const recovered = await recoverWithKey(
						client,
						recoveryInput
					);
					if (passwordMode && client.getUserId())
						savePendingRecoveryKey(
							client.getUserId()!,
							recoveryInput
						);
					return recovered;
				}
			);
			if (!result) {
				setPhase('unavailable');
				return;
			}
			setRecoveredCount(result.imported);
			setRecoveryInput('');
			await refreshStatus();
		} catch (recoverError) {
			setError(
				recoverError instanceof InvalidRecoveryKeyError
					? t('profile.encryption.recover.invalidKey')
					: t('profile.encryption.recover.error')
			);
		} finally {
			setBusy(false);
		}
	}, [clientOverride, recoveryInput, refreshStatus, t, passwordMode]);

	const onReset = useCallback(async () => {
		setBusy(true);
		setError(null);
		setSetupFailurePhase(null);
		try {
			await executeWithReadyEncryptionClient(
				clientOverride,
				getMatrixClientService(),
				resetCryptoIdentity
			);
			await refreshStatus();
		} catch {
			setError(t('profile.encryption.reset.error'));
		} finally {
			setBusy(false);
		}
	}, [clientOverride, refreshStatus, t]);

	const recoveryInputItem: InputFieldItem = {
		id: 'encryptionRecoveryKey',
		name: 'encryptionRecoveryKey',
		type: 'text',
		label: t('profile.encryption.recover.inputLabel'),
		content: recoveryInput
	};

	const recoverControls = (
		<>
			<InputField
				item={recoveryInputItem}
				inputHandle={(event) => setRecoveryInput(event.target.value)}
			/>
			<Button
				item={{
					label: t('profile.encryption.recover.cta'),
					type: BUTTON_TYPES.PRIMARY
				}}
				disabled={busy || !recoveryInput.trim()}
				buttonHandle={onRecover}
			/>
		</>
	);

	const renderHeader = () =>
		showHeading && (
			<div className="profile__content__title">
				<Headline
					text={t('profile.encryption.title')}
					semanticLevel="5"
				/>
				<Text
					text={t('profile.encryption.description')}
					type="standard"
					className="tertiary"
				/>
			</div>
		);

	if (phase === 'loading') {
		return (
			<div className="encryptionSettings">
				{renderHeader()}
				<Text
					text={t('profile.encryption.loading')}
					type="standard"
					className="tertiary"
				/>
			</div>
		);
	}

	if (phase === 'unavailable') {
		return (
			<div className="encryptionSettings">
				{renderHeader()}
				<Text
					text={t('profile.encryption.unavailable')}
					type="standard"
					className="tertiary"
				/>
			</div>
		);
	}

	return (
		<div className="encryptionSettings">
			{renderHeader()}

			{error && (
				<div
					className="encryptionSettings__error"
					role="alert"
					data-cy="encryption-setup-error"
					data-setup-phase={setupFailurePhase ?? undefined}
				>
					<Text text={error} type="standard" />
				</div>
			)}

			{phase === 'notSetUp' && (
				<>
					<p role="status">
						{t('profile.encryption.status.notSetUp')}
					</p>
					<Text
						text={t('profile.encryption.setup.explainer')}
						type="standard"
					/>
					<Button
						item={{
							label: t('profile.encryption.setup.cta'),
							type: BUTTON_TYPES.PRIMARY,
							disabled: busy
						}}
						buttonHandle={onSetUp}
					/>
				</>
			)}

			{passwordMode && (
				<div
					className="encryptionSettings__passwordRecovery"
					data-cy="password-recovery-status"
				>
					<p role="status">
						{t(
							offerExistingKeyEnrollment
								? 'encryption.passwordRecovery.notEnrolled'
								: offerStaleEnvelopeRepair
									? 'encryption.passwordRecovery.stale.explanation'
									: 'encryption.passwordRecovery.' +
										passwordStatus
						)}
					</p>
					{canOfferPasswordRecovery &&
						(recoveryKeyToShow || offerExistingKeyEnrollment) && (
							<form
								ref={enrollmentForm}
								onSubmit={async (event) => {
									event.preventDefault();
									const recoveryKey =
										recoveryKeyToShow ??
										enrollmentKey.trim();
									if (
										busy ||
										!recoveryKey ||
										!loginPassword ||
										loginPassword !== confirmLoginPassword
									)
										return;
									setBusy(true);
									setError(null);
									try {
										await reauthenticateRecovery(
											loginPassword,
											recoveryOtp
										);
										const client = await getReadyClient();
										const policy =
											getChatRecoveryPolicy(userData);
										if (
											!client ||
											!userId ||
											client.getUserId() !== userId ||
											policy.mode !== 'LOGIN_PASSWORD'
										)
											throw new Error(
												'Recovery unavailable'
											);
										await sealRecoveryKeyUnderPassword(
											client,
											userId,
											loginPassword,
											recoveryKey,
											policy.revision
										);
										setEnrollmentKey('');
										setPasswordEnvelopeMissing(false);
									} catch (error) {
										setError(
											t(
												passwordRecoveryEnrollmentErrorKey(
													error
												)
											)
										);
									} finally {
										setLoginPassword('');
										setConfirmLoginPassword('');
										setRecoveryOtp('');
										setBusy(false);
									}
								}}
							>
								<p>
									{t(
										'encryption.passwordRecovery.enrollmentExplanation'
									)}
								</p>
								{!recoveryKeyToShow && (
									<RecoveryKeyField
										value={enrollmentKey}
										disabled={busy}
										onChange={setEnrollmentKey}
									/>
								)}
								<OrisoTextField
									label={t(
										'encryption.passwordRecovery.loginPassword'
									)}
									type="password"
									autoComplete="current-password"
									value={loginPassword}
									disabled={busy}
									onChange={(event) =>
										setLoginPassword(event.target.value)
									}
								/>
								<OrisoTextField
									label={t(
										'encryption.passwordRecovery.repeatPassword'
									)}
									type="password"
									autoComplete="current-password"
									error={passwordMismatch}
									helperText={
										passwordMismatch
											? t(
													'registration.account.repeatPassword.error'
												)
											: undefined
									}
									value={confirmLoginPassword}
									disabled={busy}
									onChange={(event) =>
										setConfirmLoginPassword(
											event.target.value
										)
									}
								/>
								{userData?.twoFactorAuth?.isActive && (
									<OrisoTextField
										label={t(
											'encryption.passwordRecovery.otp'
										)}
										inputProps={{ inputMode: 'numeric' }}
										autoComplete="one-time-code"
										value={recoveryOtp}
										disabled={busy}
										onChange={(event) =>
											setRecoveryOtp(event.target.value)
										}
									/>
								)}
								<Button
									item={{
										type: BUTTON_TYPES.PRIMARY,
										label: t(
											'encryption.passwordRecovery.enroll'
										)
									}}
									disabled={
										busy ||
										(!recoveryKeyToShow &&
											!enrollmentKey.trim()) ||
										!loginPassword ||
										loginPassword !== confirmLoginPassword
									}
									buttonHandle={() =>
										enrollmentForm.current?.requestSubmit()
									}
								/>
							</form>
						)}
					{offerStaleEnvelopeRepair && (
						<StalePasswordRecovery
							userId={userId}
							resolvePolicyRevision={() => {
								const policy = getChatRecoveryPolicy(userData);
								if (policy.mode !== 'LOGIN_PASSWORD')
									throw new Error('Recovery unavailable');
								return policy.revision;
							}}
							otpRequired={!!userData?.twoFactorAuth?.isActive}
							getReadyClient={getReadyClient}
							onError={setError}
						/>
					)}
					{canOfferPasswordRecovery && !offerStaleEnvelopeRepair && (
						<Button
							item={{
								type: BUTTON_TYPES.SECONDARY,
								label: t(
									'encryption.passwordRecovery.reauthenticate'
								)
							}}
							disabled={busy}
							buttonHandle={() => void logout()}
						/>
					)}
				</div>
			)}

			{phase === 'showKey' && recoveryKeyToShow && (
				<RecoveryKeySaveStep
					fromSilentSetup={keyFromSilentSetup}
					recoveryKey={recoveryKeyToShow}
					onConfirm={onConfirmKeyStored}
				/>
			)}

			{phase === 'healthy' && (
				<>
					{/* Not while the password no longer opens the history:
					    "stays readable on new devices" would be untrue. */}
					{!offerStaleEnvelopeRepair && (
						<div
							className="encryptionSettings__status encryptionSettings__status--ok"
							data-cy="encryption-status-ok"
						>
							<Text
								text={t('profile.encryption.status.ok')}
								type="standard"
							/>
						</div>
					)}
					{/* A previously ready Matrix device may still need 4S after a document reload. */}
					{draftOwner &&
						!draftCryptography &&
						!offerStaleEnvelopeRepair &&
						!offerExistingKeyEnrollment &&
						recoverControls}
					{recoveredCount !== null && (
						<Text
							text={t('profile.encryption.recover.success', {
								count: recoveredCount
							})}
							type="standard"
							className="tertiary"
						/>
					)}
					{!passwordMode && (
						<Button
							item={{
								label: t('profile.encryption.changeKey.cta'),
								type: BUTTON_TYPES.SECONDARY,
								disabled: busy
							}}
							buttonHandle={onSetUp}
						/>
					)}
					<hr />
					<Text
						text={t('profile.encryption.reset.explainer')}
						type="standard"
						className="tertiary"
					/>
					<Button
						item={{
							label: t('profile.encryption.reset.cta'),
							type: BUTTON_TYPES.TERTIARY,
							disabled: busy
						}}
						buttonHandle={() => {
							setError(null);
							setPhase('resetConfirm');
						}}
					/>
				</>
			)}

			{phase === 'outOfSync' && (
				<>
					<div
						className="encryptionSettings__status encryptionSettings__status--warning"
						role="alert"
						data-cy="encryption-status-out-of-sync"
					>
						<Text
							text={t('profile.encryption.outOfSync.warning')}
							type="standard"
						/>
					</div>
					{/* The repair above takes the recovery key too, and
					    re-seals it under the current password as well. */}
					{!offerStaleEnvelopeRepair && recoverControls}
					<hr />
					<Text
						text={t('profile.encryption.reset.explainer')}
						type="standard"
						className="tertiary"
					/>
					<Button
						item={{
							label: t('profile.encryption.reset.cta'),
							type: BUTTON_TYPES.TERTIARY,
							disabled: busy
						}}
						buttonHandle={() => {
							setError(null);
							setPhase('resetConfirm');
						}}
					/>
				</>
			)}

			{phase === 'resetConfirm' && (
				<div
					className="encryptionSettings__resetConfirm"
					data-cy="encryption-reset-confirm"
				>
					<Text
						text={t('profile.encryption.reset.confirmWarning')}
						type="standard"
					/>
					<div className="encryptionSettings__resetActions">
						<Button
							item={{
								label: t('profile.encryption.reset.confirmCta'),
								type: BUTTON_TYPES.PRIMARY,
								disabled: busy
							}}
							buttonHandle={onReset}
						/>
						<Button
							item={{
								label: t('profile.encryption.reset.cancel'),
								type: BUTTON_TYPES.SECONDARY,
								disabled: busy
							}}
							buttonHandle={() =>
								status && setPhase(phaseForStatus(status))
							}
						/>
					</div>
				</div>
			)}
		</div>
	);
};
