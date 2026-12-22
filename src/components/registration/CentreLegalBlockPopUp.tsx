import * as React from 'react';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { CENTRE_LEGAL_BLOCK_KEY } from '../../utils/centreLegalBlock';
import { errorSnackbarEntry } from '../m3Snackbar/errorSnackbarEntry';
import { M3SnackbarHost } from '../m3Snackbar/M3SnackbarHost';
import { appSnackbarStack } from '../m3Snackbar/snackbarStack';

/**
 * Tells an advice seeker that the counselling centre their link names is
 * blocked until it published its own legal texts (ORISO-Frontend#3068).
 * Stays until closed; leaves with the registration page.
 */
export const CentreLegalBlockPopUp = ({ blocked }: { blocked: boolean }) => {
	const { t } = useTranslation();

	useEffect(() => {
		if (!blocked) return;
		appSnackbarStack.enqueue(
			errorSnackbarEntry({
				id: CENTRE_LEGAL_BLOCK_KEY,
				title: t(`${CENTRE_LEGAL_BLOCK_KEY}.title`),
				text: t(`${CENTRE_LEGAL_BLOCK_KEY}.text`),
				t
			})
		);
		return () => appSnackbarStack.dismiss(CENTRE_LEGAL_BLOCK_KEY);
	}, [blocked, t]);

	/* The public registration has no app shell: its pop-ups need a host. */
	return blocked ? <M3SnackbarHost /> : null;
};
