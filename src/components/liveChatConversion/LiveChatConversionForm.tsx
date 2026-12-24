import * as React from 'react';
import { useState } from 'react';
import { Alert, Box, Button, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { OrisoTextField } from '../form/OrisoTextField';

export interface LiveChatConversionFormProps {
	loginName: string;
	busy: boolean;
	error?: string | null;
	/** Shown above the fields, e.g. that an earlier attempt is pending. */
	notice?: string | null;
	onSubmit: (password: string) => void;
}

/**
 * Collects the durable password: after the recovery-key step, or directly when
 * the chat history is recovered with the login password (FE#2334). Built from
 * the form kit so labels never overlap the masked value (FE#2332).
 */
export const LiveChatConversionForm = ({
	loginName,
	busy,
	error,
	notice,
	onSubmit
}: LiveChatConversionFormProps) => {
	const { t } = useTranslation();
	const [password, setPassword] = useState('');
	const [repeat, setRepeat] = useState('');
	const tr = (key: string, fallback: string) =>
		t(`liveChatConversion.${key}`, fallback);
	/* The button stays pressable and Enter submits (product owner, 4 Dec
	   2026): with 15 characters the button was disabled, Enter did nothing
	   and nothing said why. Now a try names what is missing. */
	const [tried, setTried] = useState(false);
	const tooShort = password.length < 16;
	const mismatch = password !== repeat;
	const valid = loginName.length > 0 && !tooShort && !mismatch;
	return (
		<Box
			component="form"
			onSubmit={(event) => {
				event.preventDefault();
				setTried(true);
				if (valid && !busy) onSubmit(password);
			}}
			sx={{ maxWidth: 560, mx: 'auto', p: 3 }}
		>
			<Stack spacing={2}>
				<Typography component="h1" variant="h4">
					{tr('title', 'Keep your account')}
				</Typography>
				<Typography>
					{tr(
						'intro',
						'Create a password for this account. The account stays. The Live Chat is deleted at the latest 48 hours after it has ended.'
					)}
				</Typography>
				<Typography>
					{tr('loginName', 'Your login name:')}{' '}
					<strong>{loginName}</strong>
				</Typography>
				{notice && <Alert severity="info">{notice}</Alert>}
				<OrisoTextField
					type="password"
					autoComplete="new-password"
					label={tr('password', 'Password')}
					value={password}
					onChange={(event) => setPassword(event.target.value)}
					error={tried && tooShort}
					helperText={tr('passwordHelp', 'At least 16 characters')}
				/>
				<OrisoTextField
					type="password"
					autoComplete="new-password"
					label={tr('repeat', 'Repeat password')}
					value={repeat}
					onChange={(event) => setRepeat(event.target.value)}
					error={tried && !tooShort && mismatch}
					helperText={
						tried && !tooShort && mismatch
							? tr('repeatMismatch', 'The passwords do not match')
							: undefined
					}
				/>
				{error && (
					<Alert severity="error" role="alert">
						{error}
					</Alert>
				)}
				<Button variant="contained" type="submit" disabled={busy}>
					{tr('submit', 'Create my account')}
				</Button>
			</Stack>
		</Box>
	);
};
