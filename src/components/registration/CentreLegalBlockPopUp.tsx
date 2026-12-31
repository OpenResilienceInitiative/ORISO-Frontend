import * as React from 'react';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { CENTRE_LEGAL_BLOCK_KEY } from '../../utils/centreLegalBlock';
import { showCentreLegalBlock } from '../../utils/centreLegalBlockPopUp';
import { M3SnackbarHost } from '../m3Snackbar/M3SnackbarHost';
import { appSnackbarStack } from '../m3Snackbar/snackbarStack';

/**
 * Tells an advice seeker that a counselling centre is blocked until it
 * published its own legal texts (ORISO-Frontend#3068): `blocked` for the
 * centre their link names; a refusal by the server reaches the same stack
 * through `reportCentreLegalBlock`. Leaves with the registration page.
 */
export const CentreLegalBlockPopUp = ({ blocked }: { blocked: boolean }) => {
	const { t } = useTranslation();

	useEffect(() => {
		if (blocked) showCentreLegalBlock(t);
	}, [blocked, t]);

	useEffect(() => () => appSnackbarStack.dismiss(CENTRE_LEGAL_BLOCK_KEY), []);

	/* The public registration has no app shell: its pop-ups need a host. */
	return <M3SnackbarHost />;
};
