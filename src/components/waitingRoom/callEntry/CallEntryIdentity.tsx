import * as React from 'react';
import { useEffect, useRef, useState } from 'react';
import { Box, IconButton, InputAdornment, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import PersonOutlineIcon from '@mui/icons-material/PersonOutline';
import VpnKeyOutlinedIcon from '@mui/icons-material/VpnKeyOutlined';
import VisibilityIcon from '@mui/icons-material/Visibility';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff';
import { OrisoTextField } from '../../form/OrisoTextField';
import { DirectLinkPostcodeField } from '../../directLinkEntry/DirectLinkPostcodeField';
import { PasswordRuleChips } from '../../registration/accountData/PasswordRuleChips';
import { IdentitySuggestButton } from '../../registration/accountData/IdentitySuggestButton';
import { toRegistrationUsername } from '../../registration/accountData/registrationUsername';
import { registrationMd3 } from '../../registration/registrationDesign/registrationDesign';
import {
	generatePassword,
	type Pseudonym
} from '../../../utils/pseudonymGenerator';
import {
	nextAskerIdentity,
	askerPictureCanChange,
	nextAskerPicture,
	withTypedAskerName
} from '../../../utils/askerSetPicture';
import genUserIcon from '../../../resources/img/registration-md3/icons/gen-user.svg';
import genKeyIcon from '../../../resources/img/registration-md3/icons/gen-key.svg';
import genAvatarIcon from '../../../resources/img/registration-md3/icons/gen-avatar.svg';
import genDiceIcon from '../../../resources/img/registration-md3/icons/gen-dice.svg';
import { useCallEntryCopy } from './callEntryCopy';
import { CallModality } from './callEntryTypes';
import type { UsernameFeedback } from '../../registration/accountData/usernameFeedback';

export type SuggestTarget = 'password' | 'username' | 'all' | 'none';

export interface CallEntryIdentityProps {
	/** Kept for the callers; the block looks the same for both. */
	modality?: CallModality;
	identity: Pseudonym;
	onIdentityChange: (identity: Pseudonym) => void;
	username: string;
	onUsernameChange: (username: string) => void;
	password: string;
	onPasswordChange: (password: string) => void;
	/** The registration's own User-ID feedback (length, taken, retry). */
	usernameFeedback?: UsernameFeedback;
	onUsernameBlur?: () => void;
	/** No password field: the account's password is generated (#1486). */
	hidePassword?: boolean;
	/**
	 * The person pressed the closed gate without a valid password: the field
	 * turns red. Its hint names the way out, see `suggestTarget`.
	 */
	passwordAttention?: boolean;
	/**
	 * Counts the presses on the closed gate while the User-ID or password is
	 * missing; 0 = none. Each one scrolls to the button in `pulseTarget`, or
	 * with none to the field that needs fixing (Frank, 2026-12-08).
	 */
	suggestAttention?: number;
	/**
	 * Which suggest button the closed gate points at; it never replaces
	 * what the person typed (Frank, 9 Dec 2026, #2842 review). "all" when
	 * both fields are empty, "password" when only the password field is
	 * empty, "username" when the User-ID is empty, taken, or could not be
	 * checked while the password is fine, "none" otherwise (a typed value
	 * the person fixes by hand, or a User-ID check still running). The
	 * password hint follows this current target; `pulseTarget` decides
	 * what pulses.
	 */
	suggestTarget?: SuggestTarget;
	/**
	 * The button that pulses: the target of the last press, until the
	 * state moves away from it. Default: `suggestTarget`.
	 */
	pulseTarget?: SuggestTarget;
	/** `false`: only the suggest buttons change the User-ID. */
	usernameEditable?: boolean;
	/** A registered direct-link account enters a postcode (#1795). */
	askPostcode?: boolean;
	postcode?: string;
	onPostcodeChange?: (postcode: string) => void;
}

/**
 * Who the person is in the call: the registration's own identity block —
 * the suggest buttons with their icons (User-ID, password, avatar, all
 * three), the User-ID field and a password the guest sets with the rule
 * chips. The animal itself stands on the preview or the voice check, where
 * the person sees how the others will see them (Frank, 2026-12-05).
 */
export const CallEntryIdentity = ({
	identity,
	onIdentityChange,
	username,
	onUsernameChange,
	password,
	onPasswordChange,
	hidePassword = false,
	passwordAttention = false,
	suggestAttention = 0,
	suggestTarget = 'all',
	pulseTarget = suggestTarget,
	usernameFeedback,
	onUsernameBlur,
	usernameEditable = true,
	askPostcode = false,
	postcode = '',
	onPostcodeChange
}: CallEntryIdentityProps) => {
	const copy = useCallEntryCopy();
	const { t, i18n } = useTranslation();
	const locale = i18n.resolvedLanguage ?? 'de';
	const [visible, setVisible] = useState(false);
	const shown = (kind: SuggestTarget) =>
		hidePassword && kind === 'password' ? 'none' : kind;
	const target = shown(suggestTarget);
	const pulsing = shown(pulseTarget);
	const pulseOn = (kind: SuggestTarget) =>
		pulsing === kind && suggestAttention > 0;
	const block = useRef<HTMLDivElement>(null);
	const suggestRow = useRef<HTMLDivElement>(null);
	/* A press scrolls to the pulsing button; with none, to the field that
	   needs fixing by hand (#2842 review). Only on a new press. */
	const scrollTo = useRef({ pulsing, passwordAttention });
	// Kept current in an effect (not during render); it runs before the
	// scroll effect below.
	useEffect(() => {
		scrollTo.current = { pulsing, passwordAttention };
	});
	useEffect(() => {
		if (!suggestAttention) return;
		const still = window.matchMedia?.(
			'(prefers-reduced-motion: reduce)'
		).matches;
		const { pulsing: now, passwordAttention: red } = scrollTo.current;
		const field = block.current?.querySelector<HTMLElement>(
			red
				? 'input[autocomplete="new-password"]'
				: 'input[autocomplete="username"]'
		);
		const goal = now === 'none' ? field : suggestRow.current;
		goal?.scrollIntoView?.({
			block: now === 'none' ? 'center' : 'nearest',
			behavior: still ? 'auto' : 'smooth'
		});
	}, [suggestAttention]);

	/*
	 * One name (ADR "One name for the advice seeker", Frank 1 Dec 2026): a
	 * new User-ID brings the animal it names, "Avatar" changes only the
	 * colours, and a typed User-ID that names an animal draws that animal.
	 */
	const suggestUsername = () => {
		const next = nextAskerIdentity(identity, locale);
		onIdentityChange(next);
		onUsernameChange(toRegistrationUsername(next));
	};
	const suggestAvatar = () =>
		onIdentityChange({
			...identity,
			avatar: nextAskerPicture(identity.avatar)
		});
	const typeUsername = (typed: string) => {
		const next = withTypedAskerName(identity, typed);
		if (next !== identity) onIdentityChange(next);
		onUsernameChange(typed);
	};
	const suggestPassword = () => {
		// #2783: a generated password stays masked; the eye button shows it.
		onPasswordChange(generatePassword());
	};
	const suggestAll = () => {
		const next = nextAskerIdentity(identity, locale);
		onIdentityChange(next);
		onUsernameChange(toRegistrationUsername(next));
		suggestPassword();
	};
	const visibilityLabel = t(
		visible ? 'login.password.hide' : 'login.password.show'
	);

	return (
		<Box ref={block} data-testid="call-entry-identity">
			{/* The animal already stands on the preview or the voice check
			    (Frank, 2026-12-05), so the block starts with the suggestions. */}
			<Typography
				sx={{
					mb: 1,
					fontSize: 14,
					lineHeight: '20px',
					color: registrationMd3.onSurfaceVariant
				}}
			>
				{copy.suggestHint}
			</Typography>
			{/* One row (Frank, 2026-12-05). On a phone the icon stands over
			    its word, so four fit without truncating. */}
			<Box
				ref={suggestRow}
				data-testid="call-entry-suggest-row"
				sx={{
					'display': 'grid',
					'gridTemplateColumns': {
						xs: `repeat(${hidePassword ? 3 : 4}, minmax(0, 1fr))`,
						/* Desktop: the column beside the preview is narrow;
						   two by two there instead of truncating. */
						lg: 'repeat(auto-fit, minmax(140px, 1fr))'
					},
					'gap': 0.75,
					'& .MuiButton-root': {
						flexDirection: { xs: 'column', sm: 'row' },
						gap: { xs: 0.25, sm: 0 },
						px: { xs: 0.5, sm: 1 },
						fontSize: { xs: 12.5, sm: 13.5 },
						lineHeight: { xs: '16px', sm: '20px' }
					},
					'& .MuiButton-startIcon': {
						mr: { xs: 0, sm: 0.625 },
						ml: { xs: 0, sm: '-4px' }
					}
				}}
			>
				<IdentitySuggestButton
					icon={genUserIcon}
					label={t('registration.account.suggest.username')}
					onClick={suggestUsername}
					pulse={pulseOn('username')}
					pulseRound={suggestAttention}
				/>
				{!hidePassword && (
					<IdentitySuggestButton
						icon={genKeyIcon}
						label={t('registration.account.suggest.password')}
						onClick={suggestPassword}
						pulse={pulseOn('password')}
						pulseRound={suggestAttention}
					/>
				)}
				{askerPictureCanChange(identity.avatar) && (
					<IdentitySuggestButton
						icon={genAvatarIcon}
						label={t('registration.account.suggest.avatar')}
						onClick={suggestAvatar}
					/>
				)}
				<IdentitySuggestButton
					pulse={pulseOn('all')}
					pulseRound={suggestAttention}
					icon={genDiceIcon}
					label={t('registration.account.suggest.allShort')}
					onClick={suggestAll}
				/>
			</Box>

			<OrisoTextField
				value={username}
				onChange={(event) =>
					typeUsername(
						event.target.value
							.toLowerCase()
							.replace(/[^a-z0-9_-]/g, '')
					)
				}
				label={t('registration.account.username.label')}
				helperText={t(
					usernameFeedback?.helperTextKey ??
						'registration.account.username.info'
				)}
				error={usernameFeedback?.hasError}
				onBlur={onUsernameBlur}
				fullWidth
				autoComplete="username"
				inputProps={{ readOnly: !usernameEditable }}
				InputProps={{
					startAdornment: (
						<InputAdornment position="start">
							<PersonOutlineIcon
								sx={{ color: registrationMd3.onSurfaceVariant }}
							/>
						</InputAdornment>
					)
				}}
			/>
			{!hidePassword && (
				<>
					<OrisoTextField
						value={password}
						onChange={(event) =>
							onPasswordChange(event.target.value)
						}
						label={t('registration.account.password.label')}
						helperText={
							passwordAttention
								? target === 'all'
									? copy.passwordMissingHint
									: target === 'password'
										? copy.passwordOnlyMissingHint
										: password
											? copy.passwordWeakHint
											: copy.passwordHelper
								: copy.passwordHelper
						}
						error={passwordAttention}
						type={visible ? 'text' : 'password'}
						required
						fullWidth
						autoComplete="new-password"
						InputProps={{
							startAdornment: (
								<InputAdornment position="start">
									<VpnKeyOutlinedIcon
										sx={{
											color: registrationMd3.onSurfaceVariant
										}}
									/>
								</InputAdornment>
							),
							endAdornment: (
								<InputAdornment position="end">
									<IconButton
										edge="end"
										onClick={() => setVisible(!visible)}
										aria-label={visibilityLabel}
										title={visibilityLabel}
									>
										{visible ? (
											<VisibilityOffIcon />
										) : (
											<VisibilityIcon />
										)}
									</IconButton>
								</InputAdornment>
							)
						}}
					/>
					<PasswordRuleChips password={password} />
				</>
			)}
			{askPostcode && (
				<DirectLinkPostcodeField
					value={postcode}
					onChange={(value) => onPostcodeChange?.(value)}
				/>
			)}
		</Box>
	);
};
