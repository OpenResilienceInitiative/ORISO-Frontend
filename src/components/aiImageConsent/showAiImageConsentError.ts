import type { TFunction } from 'i18next';
import { appSnackbarStack } from '../m3Snackbar/snackbarStack';
import { errorSnackbarEntry } from '../m3Snackbar/errorSnackbarEntry';

/** #2976: the consent could not be stored, so nothing was sent or changed. */
export const showAiImageConsentError = (translate: TFunction) =>
	appSnackbarStack.enqueue(
		errorSnackbarEntry({
			id: 'ai-image-consent-failed',
			title: translate('aiImageConsent.error.title'),
			text: translate('aiImageConsent.error.text'),
			t: translate
		})
	);
