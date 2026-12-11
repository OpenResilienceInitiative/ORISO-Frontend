import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { createInstance } from 'i18next';
import de from '../../../resources/i18n/de/common.json';
import deInformal from '../../../resources/i18n/de@informal/common.json';
import en from '../../../resources/i18n/en/common.json';
import fr from '../../../resources/i18n/fr/common.json';
import ru from '../../../resources/i18n/ru/common.json';
import ti from '../../../resources/i18n/ti/common.json';
import tr from '../../../resources/i18n/tr/common.json';
import {
	parseEventActionParams,
	toInterpolationValues
} from '../notificationActionTarget';
import { getEventDescriptor } from './registry';
import {
	osNotificationTitleTemplate,
	renderEventStrings
} from './renderEventStrings';

const i18n = createInstance();
beforeAll(async () => {
	await i18n.init({
		lng: 'de',
		fallbackLng: { 'de@informal': ['de'], 'default': ['de'] },
		resources: {
			'de': { translation: de },
			'de@informal': { translation: deInformal },
			'en': { translation: en }
		}
	});
});

// Payload shapes as ORISO-UserService CaseHandoverService emits them today
// (buildCaseHandoverOfferParams / buildCaseHandoverParams), plus accessType.
const render = (
	eventType: string,
	payload: Record<string, unknown>,
	lng = 'de'
) =>
	renderEventStrings(
		getEventDescriptor(eventType),
		(key, options) => String(i18n.t(key, { ...options, lng })),
		{
			interpolation: toInterpolationValues(
				parseEventActionParams(
					JSON.stringify({ sessionId: 37, ...payload })
				)
			)
		}
	);
const offer = (payload: Record<string, unknown> = {}, lng?: string) =>
	render(
		'case.handover.offer.received',
		{ initiatorName: 'Lisa Simpson', caseHandoverRequestId: 7, ...payload },
		lng
	);
const granted = (payload: Record<string, unknown> = {}) =>
	render('case.handover.granted', {
		requesterName: 'Bart Simpson',
		reasonCode: 'ADVICE_NEEDED',
		reasonLabel: 'Fachliche Beratung',
		...payload
	});

describe('handover timeline entries show real names (#1714)', () => {
	it('names the offering counsellor in the historical received offer', () => {
		expect(offer().text).toBe(
			'Lisa Simpson hat Ihnen die Übernahme dieser Beratung angeboten.'
		);
	});

	it('falls back to a neutral colleague, never a raw placeholder', () => {
		const { text } = offer({ initiatorName: undefined });
		expect(text).toMatch(/^Eine Kolleg:in hat Ihnen/);
		expect(text).not.toContain('{{');
	});

	it('uses the historical informal copy for de@informal', () => {
		expect(offer({}, 'de@informal').text).toBe(
			'Lisa Simpson hat dir die Übernahme dieser Beratung angeboten.'
		);
	});

	it('uses historical wording for an English received offer', () => {
		expect(offer({}, 'en').text).toBe(
			'Lisa Simpson sent you an offer to take over this consultation.'
		);
	});
});

describe('handover wording follows the server accessType only (#1714)', () => {
	it('words a CO_ACCESS offer as temporary access, not a handover', () => {
		const { title, text } = offer({ accessType: 'CO_ACCESS' });
		expect(title).toBe('Angebot für vorübergehenden Zugriff');
		expect(text).toContain('Lisa Simpson');
		expect(text).toContain('vorübergehenden Zugriff');
		expect(text).not.toContain('übergeben');
	});

	it('keeps takeover wording for an offer without accessType (backend offers are TAKEOVER only)', () => {
		expect(offer().title).toBe('Angebot zur Fallübergabe');
	});

	it('does not claim a takeover for a grant without accessType', () => {
		const { title, text } = granted();
		expect(title).toBe('Zugriff auf den Fall freigegeben');
		expect(`${title} ${text}`).not.toMatch(/übernommen|vorübergehend|\{\{/);
	});

	it('does not infer access semantics from the reason label', () => {
		expect(granted({ reasonCode: 'TAKEOVER' }).title).toBe(
			granted({ reasonCode: 'ADVICE_NEEDED' }).title
		);
	});

	it('words a CO_ACCESS grant as temporary read access', () => {
		const { title, text } = granted({ accessType: 'CO_ACCESS' });
		expect(title).toBe('Vorübergehender Zugriff freigegeben');
		expect(text).not.toContain('übernommen');
	});

	it('keeps the takeover wording only for an explicit TAKEOVER grant', () => {
		expect(granted({ accessType: 'TAKEOVER' }).title).toBe(
			'Neue Beratungsperson hat den Fall übernommen'
		);
	});

	it('ignores an unknown accessType value', () => {
		expect(granted({ accessType: 'OWNER' }).title).toBe(
			'Zugriff auf den Fall freigegeben'
		);
	});
});

describe('handover variants exist in every locale (#1714)', () => {
	const locales = { de, en, fr, ru, ti, tr } as Record<string, any>;
	const placeholders = (value: string) =>
		(value.match(/\{\{\w+\}\}/g) || []).sort();
	it.each(Object.keys(locales))('%s', (lng) => {
		const events = locales[lng].notifications.events;
		const offerKey = events.caseHandoverOfferReceived;
		const grantKey = events.caseHandoverGranted;
		for (const entry of [
			offerKey,
			offerKey.coAccess,
			grantKey,
			grantKey.coAccess,
			grantKey.generic,
			grantKey.handBack
		]) {
			expect(entry.title).toBeTruthy();
			expect(entry.text).toBeTruthy();
		}
		// #2934: the hand-back names the returning counsellor, or nobody.
		expect(placeholders(grantKey.handBack.text)).toEqual([
			'{{toConsultantName}}'
		]);
		expect(placeholders(grantKey.handBack.textNoName)).toEqual([]);
		expect(placeholders(offerKey.text)).toEqual(['{{fromConsultantName}}']);
		expect(placeholders(offerKey.coAccess.text)).toEqual([
			'{{fromConsultantName}}'
		]);
		expect(locales[lng].caseHandover.history.unknownColleague).toBeTruthy();
	});
});

describe('offer lifecycle timeline entries (withdraw / decline / sent)', () => {
	const eventTypes = [
		'case.handover.offer.sent',
		'case.handover.offer.declined',
		'case.handover.offer.withdrawn'
	];

	it.each(eventTypes)(
		'%s renders a real title and text, never a raw key',
		(type) => {
			const { title, text } = render(type, {});
			expect(title).toBeTruthy();
			expect(text).toBeTruthy();
			expect(`${title} ${text}`).not.toMatch(
				/notifications\.events|\{\{/
			);
		}
	);

	it.each(['de', 'de@informal'])(
		'%s describes a sent offer as a historical event',
		(lng) => {
			const { text } = render('case.handover.offer.sent', {}, lng);
			expect(text).toBe(
				'Das Angebot zur Fallübergabe wurde an eine andere Beratungsperson gesendet.'
			);
		}
	);

	it('words the withdrawal as "off", not as a handover to accept', () => {
		const { title, text } = render('case.handover.offer.withdrawn', {});
		expect(title).toBe('Übergabeangebot zurückgezogen');
		expect(text).toContain('zurückgezogen');
		expect(text).not.toContain('übernehmen');
	});

	const locales = { de, en, fr, ru, tr } as Record<string, any>;
	it.each(Object.keys(locales))(
		'%s has all offer lifecycle entries',
		(lng) => {
			const events = locales[lng].notifications.events;
			for (const key of [
				'caseHandoverOfferSent',
				'caseHandoverOfferDeclined',
				'caseHandoverOfferWithdrawn'
			]) {
				expect(events[key].title).toBeTruthy();
				expect(events[key].text).toBeTruthy();
			}
			for (const key of [
				'withdraw',
				'withdrawn',
				'withdrawError',
				'withdrawConflict'
			]) {
				expect(locales[lng].caseHandover.offer[key]).toBeTruthy();
			}
			expect(
				locales[lng].caseHandover.offer.status.WITHDRAWN
			).toBeTruthy();
		}
	);
});

/* An OPT_OUT handover does not wait for the advice seeker: the counsellor is
   already in, the advice seeker may object. The OPT_IN wording ("your consent
   is required") would tell them the opposite. */
describe('consent request wording follows the clientConsent mode', () => {
	const consentRequested = (
		payload: Record<string, unknown> = {},
		lng?: string
	) =>
		render(
			'case.handover.consent.requested',
			{
				requesterName: 'Bart Simpson',
				caseHandoverRequestId: 7,
				...payload
			},
			lng
		);

	it('tells an OPT_OUT advice seeker that the counselling goes on and they may object', () => {
		const { title, text } = consentRequested({ clientConsent: 'OPT_OUT' });
		expect(text).toBe(
			'Ihre Beratung wird jetzt von Bart Simpson weitergeführt. Sie können widersprechen.'
		);
		expect(`${title} ${text}`).not.toMatch(/Zustimmung|erforderlich/);
	});

	it('names no one rather than a raw placeholder when the name is missing', () => {
		const { text } = consentRequested({
			clientConsent: 'OPT_OUT',
			requesterName: undefined
		});
		expect(text).toBe(
			'Ihre Beratung wird jetzt von einer anderen Beratungsperson weitergeführt. Sie können widersprechen.'
		);
	});

	it('words an OPT_OUT notice in English too', () => {
		expect(consentRequested({ clientConsent: 'OPT_OUT' }, 'en').text).toBe(
			'Your counselling will now be continued by Bart Simpson. You can object.'
		);
	});

	it.each([{ clientConsent: 'OPT_IN' }, {}])(
		'keeps the consent-required wording for %o',
		(payload) => {
			expect(consentRequested(payload).text).toContain(
				'Ihre Zustimmung ist laut Richtlinie erforderlich'
			);
		}
	);

	const locales = { de, en, fr, ru, ti, tr } as Record<string, any>;
	it.each(Object.keys(locales))(
		'%s has the OPT_OUT variant with the counsellor placeholder',
		(lng) => {
			const optOut =
				locales[lng].notifications.events.caseHandoverConsentRequested
					.optOut;
			expect(optOut.title).toBeTruthy();
			expect(optOut.text).toContain('{{requesterName}}');
			expect(optOut.someone).toBeTruthy();
		}
	);
});

/*
 * ORISO-Frontend#2934, product owner 11 Dec: when the case goes back to a
 * counsellor who had it before, the advice seeker's notification says so,
 * like the hand-back card in the chat, never "Neue Beratungsperson".
 */
describe('hand-back in the notification centre (#2934)', () => {
	it('words the case going back, not a new counsellor', () => {
		const { title, text } = granted({
			accessType: 'TAKEOVER',
			handBack: true,
			requesterName: 'Jacqueline B.'
		});
		expect(title).toBe('Ihre Beratungsperson ist wieder für Sie da');
		expect(text).toBe(
			'Ihre Beratungsperson Jacqueline B. ist wieder für Sie da.'
		);
		expect(`${title} ${text}`).not.toMatch(/Neue Beratungsperson/);
	});

	it('words a hand-back without a public name neutrally', () => {
		const { text } = granted({
			accessType: 'TAKEOVER',
			handBack: true,
			requesterName: undefined
		});
		expect(text).toBe(
			'Ihre bisherige Beratungsperson ist wieder für Sie da.'
		);
	});

	it('keeps the takeover wording without the marker', () => {
		expect(granted({ accessType: 'TAKEOVER' }).title).toBe(
			'Neue Beratungsperson hat den Fall übernommen'
		);
	});
});

describe('OS notification title for a hand-back (#2934)', () => {
	const descriptor = getEventDescriptor('case.handover.granted');
	it('uses the generic hand-back title, without a name', () => {
		const key = osNotificationTitleTemplate(descriptor, {
			accessType: 'TAKEOVER',
			handBack: true
		});
		expect(String(i18n.t(key))).toBe(
			'Ihre Beratungsperson ist wieder für Sie da'
		);
	});
	it('keeps the takeover title without the marker', () => {
		expect(osNotificationTitleTemplate(descriptor, {})).toBe(
			descriptor.titleTemplate
		);
	});
});
