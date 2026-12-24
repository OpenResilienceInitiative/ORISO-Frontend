import type { getCounsellingDpaFailure } from '../api/counsellingDpaFailure';
import { errorSnackbarEntry } from '../components/m3Snackbar/errorSnackbarEntry';
import { appSnackbarStack } from '../components/m3Snackbar/snackbarStack';
import { CENTRE_LEGAL_BLOCK_KEY } from './centreLegalBlock';

/** The error pop-up for a centre without its own legal texts (#3068). */
export const showCentreLegalBlock = (t: (key: string) => string) =>
	appSnackbarStack.enqueue(
		errorSnackbarEntry({
			id: CENTRE_LEGAL_BLOCK_KEY,
			title: t(`${CENTRE_LEGAL_BLOCK_KEY}.title`),
			text: t(`${CENTRE_LEGAL_BLOCK_KEY}.text`),
			t
		})
	);

/** Shows that pop-up when the server refused for this reason; else `false`. */
export const reportCentreLegalBlock = (
	failure: ReturnType<typeof getCounsellingDpaFailure>,
	t: (key: string) => string
): boolean => {
	if (failure?.key !== CENTRE_LEGAL_BLOCK_KEY) {
		return false;
	}
	showCentreLegalBlock(t);
	return true;
};
