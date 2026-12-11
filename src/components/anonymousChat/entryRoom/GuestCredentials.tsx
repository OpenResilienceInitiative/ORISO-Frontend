import * as React from 'react';
import { useCopiedFeedback } from '../../../hooks/useCopiedFeedback';
import { useEffect, useRef, useState } from 'react';
import { Box, IconButton, InputAdornment, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import PersonOutlineIcon from '@mui/icons-material/PersonOutline';
import VpnKeyOutlinedIcon from '@mui/icons-material/VpnKeyOutlined';
import { ReactComponent as ShowPasswordIcon } from '../../../resources/img/icons/eye.svg';
import { ReactComponent as HidePasswordIcon } from '../../../resources/img/icons/eye-closed.svg';
import ContentCopyOutlinedIcon from '@mui/icons-material/ContentCopyOutlined';
import CheckOutlinedIcon from '@mui/icons-material/CheckOutlined';
import { OrisoTextField } from '../../form/OrisoTextField';
import { PasswordRuleChips } from '../../registration/accountData/PasswordRuleChips';
import { registrationMd3 } from '../../registration/registrationDesign/registrationDesign';
import { translateWithFallback } from '../../../utils/translationFallback';

/** The live-chat guest's one identity (#2988): the login and its password. */
export interface GuestCredentialsValue {
	username: string;
	password: string;
}

export interface GuestCredentialsProps extends GuestCredentialsValue {
	/** The guest may set their own password. Absent: read-only (the account
	 *  exists with this one). */
	onPasswordChange?: (password: string) => void;
	/** The password failed the registration's rule — on "Zum Warteraum", or
	 *  refused by the server. The field turns red and says so. */
	passwordAttention?: boolean;
	disabled?: boolean;
}

/**
 * User-ID and password of a live-chat guest, each with a copy button, and
 * the sentence that says why to keep them: after the 15-minute sign-out the
 * guest signs in again with exactly these (Frank, 11 Dec 2026, #2988).
 *
 * Built from the registration's own parts — `OrisoTextField` (which keeps a
 * password out of the page HTML, FE#2582), the eye button and the
 * `PasswordRuleChips` of the platform's password rule. The copy result is
 * awaited, as on `SaveCredentialsCard` and `CopyLinkField`: "kopiert" only
 * when the browser really copied. The password lives in the caller's state
 * only; nothing here stores it.
 */
export const GuestCredentials = ({
	username,
	password,
	onPasswordChange,
	passwordAttention = false,
	disabled = false
}: GuestCredentialsProps) => {
	const { t } = useTranslation();
	const tr = (key: string, fallback: string) =>
		translateWithFallback(t, `liveChat.entry.credentials.${key}`, fallback);
	const editable = Boolean(onPasswordChange);
	const [visible, setVisible] = useState(false);
	const { copied, copy: markCopied } = useCopiedFeedback<
		'username' | 'password'
	>();
	const passwordRef = useRef<HTMLInputElement>(null);

	/* The closed gate points at the field that needs fixing. */
	useEffect(() => {
		if (passwordAttention) passwordRef.current?.focus();
	}, [passwordAttention]);

	const copy = (which: 'username' | 'password') =>
		markCopied(which, async () => {
			if (!navigator.clipboard?.writeText) throw new Error('unavailable');
			await navigator.clipboard.writeText(
				which === 'username' ? username : password
			);
		});

	const usernameLabel = tr('username', 'Benutzername');
	const passwordLabel = tr('password', 'Passwort');
	const visibilityLabel = t(
		visible ? 'login.password.hide' : 'login.password.show'
	);
	const copyButton = (which: 'username' | 'password') => (
		<IconButton
			edge="end"
			onClick={() => void copy(which)}
			aria-label={
				which === 'username'
					? tr('copyUsername', 'Benutzername kopieren')
					: tr('copyPassword', 'Passwort kopieren')
			}
			data-cy={`guest-credentials-copy-${which}`}
		>
			{copied === which ? (
				<CheckOutlinedIcon aria-hidden />
			) : (
				<ContentCopyOutlinedIcon aria-hidden />
			)}
		</IconButton>
	);
	const iconSx = { color: registrationMd3.onSurfaceVariant };

	return (
		<Box
			data-cy="guest-credentials"
			sx={{ width: '100%', maxWidth: 560, mx: 'auto', textAlign: 'left' }}
		>
			<Typography
				sx={{
					mb: 1.5,
					fontSize: 14,
					lineHeight: '20px',
					color: registrationMd3.onSurfaceVariant
				}}
			>
				{tr(
					'note',
					'Notieren Sie Benutzername und Passwort. Damit kommen Sie in diesen Chat zurück, falls die Verbindung abbricht.'
				)}
			</Typography>
			<Box
				sx={{
					display: 'grid',
					gridTemplateColumns: {
						xs: 'minmax(0, 1fr)',
						sm: 'repeat(2, minmax(0, 1fr))'
					},
					columnGap: 1.5
				}}
			>
				<OrisoTextField
					value={username}
					label={usernameLabel}
					name="username"
					autoComplete="username"
					fullWidth
					inputProps={{ readOnly: true }}
					InputProps={{
						startAdornment: (
							<InputAdornment position="start">
								<PersonOutlineIcon sx={iconSx} />
							</InputAdornment>
						),
						endAdornment: (
							<InputAdornment position="end">
								{copyButton('username')}
							</InputAdornment>
						)
					}}
				/>
				<OrisoTextField
					value={password}
					onChange={(event) => onPasswordChange?.(event.target.value)}
					label={passwordLabel}
					name="password"
					type={visible ? 'text' : 'password'}
					autoComplete="new-password"
					fullWidth
					disabled={disabled && editable}
					error={passwordAttention}
					helperText={
						passwordAttention
							? translateWithFallback(
									t,
									'registration.callEntry.passwordWeakHint',
									'Das Passwort erfüllt noch nicht alle Regeln.'
								)
							: undefined
					}
					inputRef={passwordRef}
					inputProps={{ readOnly: !editable }}
					InputProps={{
						startAdornment: (
							<InputAdornment position="start">
								<VpnKeyOutlinedIcon sx={iconSx} />
							</InputAdornment>
						),
						endAdornment: (
							<InputAdornment position="end">
								<IconButton
									onClick={() => setVisible(!visible)}
									aria-label={visibilityLabel}
									title={visibilityLabel}
								>
									{visible ? (
										<HidePasswordIcon aria-hidden />
									) : (
										<ShowPasswordIcon aria-hidden />
									)}
								</IconButton>
								{copyButton('password')}
							</InputAdornment>
						)
					}}
				/>
			</Box>
			{editable && <PasswordRuleChips password={password} />}
			<Typography
				component="output"
				aria-live="polite"
				sx={{
					minHeight: 20,
					fontSize: 13,
					lineHeight: '20px',
					color:
						copied === 'failed'
							? registrationMd3.error
							: registrationMd3.onSurfaceVariant
				}}
			>
				{copied === 'username' &&
					tr('copiedUsername', 'Benutzername kopiert.')}
				{copied === 'password' &&
					tr('copiedPassword', 'Passwort kopiert.')}
				{copied === 'failed' &&
					tr(
						'copyFailed',
						'Kopieren hat nicht geklappt. Bitte schreiben Sie es von Hand ab.'
					)}
			</Typography>
		</Box>
	);
};
