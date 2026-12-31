import * as React from 'react';
import { Alert, Box, Button } from '@mui/material';
import { useTranslation } from 'react-i18next';

export interface SharedCallClosedProps {
	/** #1052: the counsellor removed this guest from the call. */
	removed?: boolean;
	/** The call this guest was in is over for them. */
	ended?: boolean;
	/** Shown above the way on: why entering failed, and "try again". */
	children?: React.ReactNode;
}

/**
 * What a running-call guest sees once they are outside the call: after it
 * ended, after the counsellor removed them, or (as `children`) when
 * entering failed. A guest has no conversation view to fall back to, so the
 * one way on is the list of their own conversations.
 */
export const SharedCallClosed = ({
	removed = false,
	ended = false,
	children
}: SharedCallClosedProps) => {
	const { t } = useTranslation();
	return (
		<Box sx={{ maxWidth: 480, mx: 'auto', p: 3 }}>
			{removed && (
				<Alert severity="info">
					{t('calls.share.removedFromCall')}
				</Alert>
			)}
			{ended && (
				<Alert severity="info">
					{t('notifications.events.callEnded.title')}
				</Alert>
			)}
			{children}
			<Button href="/sessions/user/view">
				{t('calls.share.openConversations')}
			</Button>
		</Box>
	);
};
