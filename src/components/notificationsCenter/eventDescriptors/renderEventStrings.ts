/**
 * WP-06 Activity Timeline — client-side string rendering (Slice 0a).
 *
 * Renders an event's visible title/text from its i18n templates (ADR-AT-01: the
 * server record is text-free; every visible string is produced client-side).
 *
 * Migration bridge: until the strict text-free record migration lands (Slice 2)
 * the backend still sends `title`/`text`. Those are passed as `fallbackTitle` /
 * `fallbackText` and used only as the i18n `defaultValue`, so:
 *   - seeded types render from their template, and
 *   - not-yet-migrated / unknown types still show the server text instead of a
 *     raw key.
 * When the server stops sending text, the templates become the sole source and
 * nothing else here changes — no server-side rendered text is introduced.
 */

import { ADDON_NOTIFICATION_EVENT_TYPE } from './registry';
import { EventActionParams, EventDescriptor } from './types';

/** Minimal translate signature, satisfied by i18next's `t`. */
export type TranslateFn = (
	key: string,
	options?: Record<string, unknown>
) => string;

export interface EventStringInput {
	/** Server-provided title used only as i18n defaultValue (pre-Slice-2). */
	fallbackTitle?: string | null;
	/** Server-provided text used only as i18n defaultValue (pre-Slice-2). */
	fallbackText?: string | null;
	/** Structured interpolation values for the template (e.g. name, topic). */
	interpolation?: Record<string, unknown>;
}

export interface RenderedEventStrings {
	title: string;
	text: string;
}

/**
 * Handover events whose wording depends on the frozen server `accessType`
 * (CO_ACCESS = temporary read access, TAKEOVER = case changes hands).
 * `withoutAccessType` names the variant used while the producer does not send
 * the field: `null` keeps the base (takeover) wording, which is only allowed
 * when the backend can emit nothing else for that event.
 */
const HANDOVER_ACCESS_WORDING: Record<
	string,
	{ withoutAccessType: 'generic' | null }
> = {
	// ORISO-UserService creates colleague offers as TAKEOVER only
	// (CaseHandoverService#createOffer rejects CO_ACCESS reasons).
	'case.handover.offer.received': { withoutAccessType: null },
	// Granted covers both a temporary co-access and a completed takeover.
	'case.handover.granted': { withoutAccessType: 'generic' }
};

/**
 * FE#1952: a direct-link knock names the call it is for. `medium` comes from
 * the producer's params; without it the base wording ("someone is knocking")
 * stays true for both media.
 */
const MEDIUM_WORDING: Record<string, Record<string, string>> = {
	'call.knock.requested': { VIDEO: 'video', AUDIO: 'audio' }
};

/**
 * The consent request is sent for OPT_IN (the case waits for the advice
 * seeker's yes) and for OPT_OUT (the counsellor is already in and the advice
 * seeker may object). `clientConsent` comes from the producer's params; without
 * it the base (OPT_IN) wording stays.
 */
const CONSENT_REQUESTED_EVENT = 'case.handover.consent.requested';

/**
 * ORISO-UserService#1874: events whose appointment time is not in the
 * plaintext feed. The card loads it by `appointmentId`; once both
 * `appointmentDate` and `appointmentTime` are known the text names them,
 * otherwise the base wording, which needs no time, stays.
 */
export const APPOINTMENT_TIME_EVENT_TYPES: ReadonlySet<string> = new Set([
	'appointment.cancelled.absence'
]);

const nonEmpty = (value: unknown): string | undefined =>
	typeof value === 'string' && value.trim() ? value : undefined;

// The add-on's own plain text, never an i18n template: it may contain
// characters i18next would escape.
const renderAddonStrings = (
	descriptor: EventDescriptor,
	translate: TranslateFn,
	input: EventStringInput
): RenderedEventStrings => {
	const title =
		nonEmpty(input.interpolation?.addonTitle) ??
		nonEmpty(input.fallbackTitle);
	const text =
		nonEmpty(input.interpolation?.addonText) ??
		nonEmpty(input.fallbackText);
	return {
		title: title ?? translate(descriptor.titleTemplate),
		text: text ?? (title ? '' : translate(descriptor.textTemplate))
	};
};

/**
 * The i18n key of a lock-screen / OS notification title. Those surfaces get a
 * generic title only, never a name or server text. #2934: a hand-back has its
 * own generic title ("Ihre Beratungsperson ist wieder für Sie da"), not the
 * takeover title.
 */
export const osNotificationTitleTemplate = (
	descriptor: EventDescriptor,
	params?: EventActionParams
): string =>
	descriptor.eventType === 'case.handover.granted' &&
	params?.handBack === true &&
	params?.accessType !== 'CO_ACCESS'
		? descriptor.titleTemplate.replace(/\.title$/, '.handBack.title')
		: descriptor.titleTemplate;

export const renderEventStrings = (
	descriptor: EventDescriptor,
	translate: TranslateFn,
	input: EventStringInput = {}
): RenderedEventStrings => {
	if (descriptor.eventType === ADDON_NOTIFICATION_EVENT_TYPE) {
		return renderAddonStrings(descriptor, translate, input);
	}
	const interpolation: Record<string, unknown> = { ...input.interpolation };
	let titleTemplate = descriptor.titleTemplate;
	let textTemplate = descriptor.textTemplate;
	const handover = HANDOVER_ACCESS_WORDING[descriptor.eventType];
	if (handover) {
		// #1714: real names from the producer; never a raw {{placeholder}}.
		interpolation.fromConsultantName =
			interpolation.initiatorName ||
			translate('caseHandover.history.unknownColleague');
		interpolation.toConsultantName =
			interpolation.requesterName ||
			translate('caseHandover.history.unknownColleague');
		// The persisted event owns the access semantics. A reason label can
		// not reconstruct policy, so an absent accessType falls back to the
		// wording that is true for every access type this event can carry.
		// #2934: the case went back to a counsellor who had it before.
		const handBack =
			descriptor.eventType === 'case.handover.granted' &&
			interpolation.handBack === 'true' &&
			interpolation.accessType !== 'CO_ACCESS';
		const variant = handBack
			? 'handBack'
			: interpolation.accessType === 'CO_ACCESS'
				? 'coAccess'
				: interpolation.accessType === 'TAKEOVER'
					? null
					: handover.withoutAccessType;
		if (variant) {
			titleTemplate = titleTemplate.replace(
				/\.title$/,
				`.${variant}.title`
			);
			textTemplate = textTemplate.replace(
				/\.text$/,
				handBack && !nonEmpty(interpolation.requesterName)
					? `.${variant}.textNoName`
					: `.${variant}.text`
			);
		}
	}
	const consentVariant =
		descriptor.eventType === CONSENT_REQUESTED_EVENT &&
		interpolation.clientConsent === 'OPT_OUT'
			? 'optOut'
			: null;
	if (consentVariant) {
		titleTemplate = titleTemplate.replace(
			/\.title$/,
			`.${consentVariant}.title`
		);
		textTemplate = textTemplate.replace(
			/\.text$/,
			`.${consentVariant}.text`
		);
		// The variant names the counsellor; never a raw {{requesterName}}.
		interpolation.requesterName =
			nonEmpty(interpolation.requesterName) ??
			translate(textTemplate.replace(/\.text$/, '.someone'));
	}
	// #2974: the new lead reads what they took over.
	if (
		descriptor.eventType === 'group_chat.taken_over' &&
		interpolation.teamChat === 'true'
	) {
		textTemplate = textTemplate.replace(/\.text$/, '.teamChat.text');
	}
	const mediumVariant =
		MEDIUM_WORDING[descriptor.eventType]?.[
			String(interpolation.medium ?? '')
		];
	if (mediumVariant) {
		titleTemplate = titleTemplate.replace(
			/\.title$/,
			`.${mediumVariant}.title`
		);
		textTemplate = textTemplate.replace(
			/\.text$/,
			`.${mediumVariant}.text`
		);
	}
	if (
		APPOINTMENT_TIME_EVENT_TYPES.has(descriptor.eventType) &&
		nonEmpty(interpolation.appointmentDate) &&
		nonEmpty(interpolation.appointmentTime)
	) {
		textTemplate = textTemplate.replace(/\.text$/, '.withTime.text');
	}
	const title = translate(titleTemplate, {
		defaultValue: input.fallbackTitle ?? '',
		...interpolation
	});
	const text = translate(textTemplate, {
		defaultValue: input.fallbackText ?? '',
		...interpolation
	});
	return { title, text };
};
