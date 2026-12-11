import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { CallEntryBlocker, CallModality } from './callEntryTypes';

export interface CallEntryBlockerCopy {
	title: string;
	body: string;
	steps: string[];
	action: string;
}

const KEY = 'registration.callEntry';

/**
 * The call entry's words (ORISO-Frontend#1386, #2792), from the
 * `registration.callEntry.*` keys in every locale. Words the knock wait
 * dialog already says (device names, "Nicht mehr warten", "Erneut prüfen")
 * come from its `knockWait.*` keys, so both places say the same.
 */
export const callEntryCopyOf = (t: TFunction) => {
	const byModality = (key: string): Record<CallModality, string> => ({
		video: t(`${KEY}.${key}.video`),
		audio: t(`${KEY}.${key}.audio`)
	});
	const retry = t('knockWait.ready.retry');
	const thenRetry = t(`${KEY}.blocker.thenRetry`, { action: retry });
	const toMessages = t(`${KEY}.blocker.toMessages`);
	const blockerText = (
		blocker: CallEntryBlocker,
		steps: string[],
		action: string
	): CallEntryBlockerCopy => ({
		title: t(`${KEY}.blocker.${blocker}.title`),
		body: t(`${KEY}.blocker.${blocker}.body`),
		steps,
		action
	});

	return {
		kicker: byModality('kicker'),
		statusLine: byModality('statusLine'),
		title: byModality('title'),
		intro: byModality('intro'),
		devices: {
			camera: t('knockWait.devices.camera'),
			microphone: t('knockWait.devices.microphone'),
			speaker: t(`${KEY}.speaker`)
		},
		cameraOff: t(`${KEY}.cameraOff`),
		micOn: t('knockWait.devices.micOn'),
		micOff: t('knockWait.devices.micOff'),
		cameraOn: t(`${KEY}.cameraOn`),
		cameraOffToggle: t(`${KEY}.cameraOffToggle`),
		cameraMissing: t(`${KEY}.cameraMissing`),
		cameraRetry: t('knockWait.devices.cameraNotice.retry'),
		micMeter: t('knockWait.devices.micMeter'),
		micHeard: t(`${KEY}.micHeard`),
		micWaiting: t(`${KEY}.micWaiting`),
		micMuted: t(`${KEY}.micMuted`),
		speakerTest: t(`${KEY}.speakerTest`),
		speakerPlaying: t(`${KEY}.speakerPlaying`),
		speakerQuestion: t(`${KEY}.speakerQuestion`),
		speakerYes: t(`${KEY}.speakerYes`),
		speakerNo: t(`${KEY}.speakerNo`),
		speakerHeard: t(`${KEY}.speakerHeard`),
		speakerNotHeard: t(`${KEY}.speakerNotHeard`),
		headsetTip: t(`${KEY}.headsetTip`),
		/* Says what the suggest buttons do instead of the registration's
		   "Daten automatisch vorschlagen" (Frank, 2026-12-07). */
		suggestHint: t(`${KEY}.suggestHint`),
		avatarHint: byModality('avatarHint'),
		passwordHelper: t(`${KEY}.passwordHelper`),
		passwordMissingHint: t(`${KEY}.passwordMissingHint`),
		/* Only the password missing: the hint names "Passwort", which keeps
		   the typed User-ID (Frank, 9 Dec 2026). */
		passwordOnlyMissingHint: t(`${KEY}.passwordOnlyMissingHint`),
		/* Typed but weak: the red field says why (#2842 review). */
		passwordWeakHint: t(`${KEY}.passwordWeakHint`),
		join: byModality('join'),
		consent: {
			heading: t(`${KEY}.consent.heading`),
			subtitle: t(`${KEY}.consent.subtitle`),
			decline: t(`${KEY}.consent.decline`),
			missing: t(`${KEY}.consent.missing`)
		},
		/** "Noch offen: User-ID, Passwort". */
		missing: (items: string) => t(`${KEY}.missing`, { items }),
		missingName: t(`${KEY}.missingName`),
		missingPassword: t(`${KEY}.missingPassword`),
		missingPostcode: t(`${KEY}.missingPostcode`),
		missingMicrophone: t(`${KEY}.missingMicrophone`),
		allSet: t(`${KEY}.allSet`),
		joining: t(`${KEY}.joining`),
		/* FE#2542: the wait for the counsellor, on this page. */
		waiting: {
			label: t(`${KEY}.waiting.label`),
			status: t('knockWait.waiting.statusCall'),
			stop: t('knockWait.waiting.cancel')
		},
		turnedDown: t(`${KEY}.turnedDown`),
		waitEnded: t(`${KEY}.waitEnded`),
		blocker: {
			permissionDenied: blockerText(
				'permissionDenied',
				[
					t(`${KEY}.blocker.permissionDenied.step1`),
					t(`${KEY}.blocker.permissionDenied.step2`),
					thenRetry
				],
				retry
			),
			noDevice: blockerText('noDevice', [], retry),
			deviceBusy: blockerText(
				'deviceBusy',
				[t(`${KEY}.blocker.deviceBusy.step1`), thenRetry],
				retry
			),
			notOpenYet: blockerText(
				'notOpenYet',
				[],
				t(`${KEY}.blocker.notOpenYet.action`)
			),
			callEnded: blockerText('callEnded', [], toMessages),
			linkInvalid: blockerText('linkInvalid', [], toMessages)
		} satisfies Record<CallEntryBlocker, CallEntryBlockerCopy>
	};
};

export type CallEntryCopy = ReturnType<typeof callEntryCopyOf>;

/** The call entry's words in the app's current language. */
export const useCallEntryCopy = (): CallEntryCopy => {
	// react-i18next hands out a new `t` when the language changes.
	const { t } = useTranslation();
	return useMemo(() => callEntryCopyOf(t), [t]);
};
