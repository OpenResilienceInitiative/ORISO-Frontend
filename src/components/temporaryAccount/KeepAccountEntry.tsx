import * as React from 'react';
import { useCallback, useContext, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Box, Button } from '@mui/material';
import {
	AUTHORITIES,
	hasUserAuthority
} from '../../globalState/helpers/stateHelpers';
import { UserDataContext } from '../../globalState/context/UserDataContext';
import type { UserDataInterface } from '../../globalState/interfaces/UserDataInterface';
import { Headline } from '../headline/Headline';
import { Text } from '../text/Text';
import { KeepAccountDialog } from './KeepAccountDialog';

/**
 * UserService#1662: "Konto behalten" is offered to an asker whose account is
 * temporary, and only when the server says keeping will succeed
 * (`temporaryAccountKeepAllowed`: the guest entered under "Gast wählt"). A
 * server that does not say offers nothing.
 */
export const isKeepableTemporaryAccount = (
	userData: UserDataInterface | null | undefined
): boolean =>
	Boolean(
		userData?.temporaryAccount &&
			userData.temporaryAccountKeepAllowed === true &&
			hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData)
	);

/**
 * The keep-account dialog for any entry point (profile card, conversation
 * menu). A keep the server still refuses explains itself in the dialog. The
 * user data is refreshed when the dialog closes after a
 * kept account, so the success message stays readable and the hidden
 * functions come back afterwards.
 */
export const useKeepAccountDialog = ({
	reason,
	onKeptAndClosed
}: {
	/** Said before the usual text: why keeping is asked for now (B14). */
	reason?: string;
	/** After the dialog closed on a kept account (B14: then the message). */
	onKeptAndClosed?: () => void;
} = {}) => {
	// Outside the signed-in app (a test, a story) there is no user data.
	const { userData, reloadUserData } = useContext(UserDataContext) ?? {
		userData: null,
		reloadUserData: undefined
	};
	const [open, setOpen] = useState(false);
	const kept = useRef(false);
	const available = isKeepableTemporaryAccount(userData);

	const close = useCallback(() => {
		setOpen(false);
		if (kept.current) {
			kept.current = false;
			void reloadUserData?.();
			onKeptAndClosed?.();
		}
	}, [onKeptAndClosed, reloadUserData]);

	const dialog =
		open && userData ? (
			<KeepAccountDialog
				open
				userName={userData.userName}
				account={userData}
				onClose={close}
				onKept={() => {
					kept.current = true;
				}}
				reason={reason}
			/>
		) : null;

	return { available, openDialog: () => setOpen(true), dialog };
};

/**
 * B14 (Frank, 8 Dec 2026): "Nachricht hinterlassen" only with an account.
 * A temporary guest keeps theirs first ("Konto behalten", with the reason),
 * then `leave` runs; one who may not keep it gets no offer (`undefined`).
 * Shared by every place that knocks, so no path skips the gate.
 */
export const useLeaveMessageGate = (
	leave: (() => void) | undefined,
	reason: string
) => {
	const context = useContext(UserDataContext);
	const userData = context?.userData;
	const keep = useKeepAccountDialog({ reason, onKeptAndClosed: leave });
	/* Inside the app the profile may still be loading: then nobody knows
	   yet whether this is a temporary guest — fail closed (CodeRabbit).
	   Outside it (a story, a test) there is no profile to wait for. */
	const loading = context !== undefined && context !== null && !userData;
	const leaveMessage =
		!leave || loading
			? undefined
			: !userData?.temporaryAccount
				? leave
				: keep.available
					? keep.openDialog
					: undefined;
	return { leaveMessage, dialog: keep.dialog };
};

/** The profile card: what keeping means, and the button that opens the dialog. */
export const KeepAccountEntry = () => {
	const { t } = useTranslation();
	const { available, openDialog, dialog } = useKeepAccountDialog();
	if (!available && !dialog) return null;
	return (
		<div className="keepAccountEntry" data-testid="keep-account-entry">
			<div className="profile__content__title">
				<Headline
					text={t('guestAccountMode.keep.action')}
					semanticLevel="3"
					styleLevel="5"
				/>
				<Text
					text={t('guestAccountMode.keep.actionDescription')}
					type="standard"
					className="tertiary"
				/>
			</div>
			<Box sx={{ display: 'flex', justifyContent: 'center', mt: 1 }}>
				<Button
					variant="contained"
					onClick={openDialog}
					sx={{ textTransform: 'none', borderRadius: '20px' }}
				>
					{t('guestAccountMode.keep.action')}
				</Button>
			</Box>
			{dialog}
		</div>
	);
};
