import { readFileSync } from 'node:fs';
import { globSync } from 'glob';
import { describe, expect, it } from 'vite-plus/test';
import deTranslations from '../resources/i18n/de/common.json';
import deInformalTranslations from '../resources/i18n/de@informal/common.json';
import enTranslations from '../resources/i18n/en/common.json';
import frTranslations from '../resources/i18n/fr/common.json';
import ruTranslations from '../resources/i18n/ru/common.json';
import tiTranslations from '../resources/i18n/ti/common.json';
import trTranslations from '../resources/i18n/tr/common.json';
import {
	consultantWalkthroughTour,
	frontendTours
} from '../components/productTour/tourDefinitions';
import { resolveTourSteps } from '../components/productTour/tourEngine';
import type { TourDefinition } from '../components/productTour/types';
import {
	PRACTICE_ENQUIRIES_ROUTE,
	PRACTICE_LIVE_CHAT_QUEUE_ROUTE,
	PRACTICE_LIVE_CHAT_SETTINGS_ROUTE
} from './practiceRoutes';
import { LIVE_CHAT_QUEUE_PATH } from '../components/app/liveChatRailTarget';
import { PRACTICE_TOUR_EVENTS } from './practiceTourEvents';
import { practiceMailCounsellingTour } from './practiceMailCounsellingTour';
import { PRACTICE_CALL_TARGETS } from './practiceCallTargets';
import {
	PRACTICE_GROUP_CIRCLE_EDIT_STEP_ID,
	PRACTICE_TOUR_IDS
} from './practiceTourIds';
import {
	isPracticeTourAvailable,
	practiceCalendarTour,
	practiceGroupCircleTour,
	practiceHostedTours,
	practiceIntroTour,
	practiceLiveChatTour,
	practiceSupervisionTour,
	practiceTeamDiscussionTour,
	practiceTimelineTour
} from './practiceTours';
import {
	TEAM_DISCUSSION_TOUR_ID,
	TEAM_DISCUSSION_TOUR_VERSION
} from '../components/productTour/tours/teamDiscussionTour';
import {
	consultantGroupCircleTour,
	GROUP_CIRCLE_SETTINGS_OPENED,
	GROUP_CIRCLE_STOP_DIALOG_LEFT,
	GROUP_CIRCLE_TOUR_VERSION
} from '../components/productTour/tours/groupCircleTour';
import { LIVE_CHAT_END_DIALOG_LEFT } from '../components/productTour/tours/liveChatTour';
import {
	CALENDAR_TOUR_VERSION,
	consultantCalendarTour
} from '../components/productTour/tours/calendarTour';
import {
	consultantTimelineTour,
	TIMELINE_TOUR_VERSION
} from '../components/productTour/tours/timelineTour';

const resolveKey = (bundle: object, key: string): unknown =>
	key.split('.').reduce<any>((node, part) => node?.[part], bundle);

const bundledLocales: Array<[string, object]> = [
	['de', deTranslations],
	['de@informal', deInformalTranslations],
	['en', enTranslations],
	['fr', frTranslations],
	['ru', ruTranslations],
	['ti', tiTranslations],
	['tr', trTranslations]
];

const keysOf = (tour: TourDefinition): string[] => [
	tour.titleKey,
	tour.summaryKey,
	...tour.steps.flatMap((s) => [s.titleKey, s.contentKey])
];

const stepIds = (steps: Array<{ id: string }>) => steps.map((s) => s.id);

const TEAM_OFF = { flags: { featureTeamDiscussionEnabled: false } };

describe('practice tours registry', () => {
	it('hosts every practice tour under an id the guard allows, and has no practice cards any more', () => {
		expect(practiceHostedTours.map((t) => t.id)).toEqual([
			...PRACTICE_TOUR_IDS
		]);
		// FE#2545: the Einführung absorbed the card "Übung: Anfrage annehmen";
		// the old card id is no practice tour any more.
		expect(PRACTICE_TOUR_IDS).not.toContain('consultant-practice-accept');
		expect(practiceIntroTour.id).toBe('consultant-walkthrough');
		expect(practiceSupervisionTour.id).toBe(
			'consultant-practice-supervision'
		);
	});

	it.each(practiceHostedTours.map((t) => [t.id, t] as const))(
		'%s is a consultant tour that ESC and overlay clicks cannot skip',
		(_id, tour) => {
			expect(tour.surface).toBe('frontend');
			expect(tour.audiences).toEqual(['consultant']);
			expect(tour.dismissible).toBe(false);
			expect(tour.requiredTargetPolicy).toBe('stop');
		}
	);

	it.each(practiceHostedTours.map((t) => [t.id, t] as const))(
		'%s has unique step ids and kebab-case targets',
		(_id, tour) => {
			const ids = stepIds(tour.steps);
			expect(new Set(ids).size).toBe(ids.length);
			tour.steps.forEach((step) => {
				if (step.target) {
					expect(step.target).toMatch(/^[a-z0-9-]+$/);
				}
			});
		}
	);
});

describe('practice mail counselling copy', () => {
	it.each(bundledLocales.filter(([locale]) => locale !== 'de@informal'))(
		'provides every step in %s',
		(_locale, bundle) => {
			keysOf(practiceMailCounsellingTour).forEach((key) => {
				expect(resolveKey(bundle, key), key).toEqual(
					expect.any(String)
				);
			});
		}
	);
});

describe('practiceIntroTour (FE#2545, Einführung with a practice enquiry)', () => {
	const tour = practiceIntroTour;
	const step = (id: string) => tour.steps.find((s) => s.id === id)!;
	const de = (key: string) => resolveKey(deTranslations, key) as string;

	it('is the Einführung: same id and version as its watch-only fallback, version 3 so it shows as new', () => {
		expect(tour.id).toBe(consultantWalkthroughTour.id);
		// PO: reworked tours show as new. Version 3 (Frank, 2026-12-01) added
		// the navigation icons and the high-level points to the watch-only one.
		expect(tour.version).toBe(3);
		expect(consultantWalkthroughTour.version).toBe(3);
		expect(tour.titleKey).toBe(consultantWalkthroughTour.titleKey);
		expect(tour.summaryKey).toBe(consultantWalkthroughTour.summaryKey);
		expect(de(tour.titleKey)).toBe('Einführung');
		expect(practiceHostedTours).toContain(tour);
		// The watch-only Einführung stays in the Help list and the auto-run.
		expect(frontendTours).toContain(consultantWalkthroughTour);
		expect(frontendTours).not.toContain(tour);
	});

	it('shares the lists and the archive with the watch-only Einführung', () => {
		const watchOnly = consultantWalkthroughTour.steps.map((s) => s.id);
		['intro', 'enquiries', 'my-sessions', 'archive'].forEach((id) =>
			expect(watchOnly).toContain(id)
		);
	});

	it('is a guided flow: not dismissible, a missing required control stops it', () => {
		expect(tour.dismissible).toBe(false);
		expect(tour.requiredTargetPolicy).toBe('stop');
		expect(tour.when).toBeUndefined();
		expect(tour.steps.filter((s) => s.when)).toEqual([]);
		expect(tour.steps.filter((s) => s.optional)).toEqual([]);
	});

	it('tells one story: the lists, the practice enquiry opened, accepted and answered, the answer, then the lists again', () => {
		expect(tour.steps.map((s) => [s.id, s.target])).toEqual([
			['intro', ''],
			['enquiries', 'consultant-enquiries-list'],
			['open-enquiry', 'enquiry-list-item'],
			['accept', 'enquiry-accept-button'],
			['reply', 'session-composer'],
			['answered', ''],
			['my-sessions', 'consultant-sessions-list'],
			['archive', 'sessions-archive-tab'],
			['done', '']
		]);
		expect(stepIds(resolveTourSteps(tour))).toEqual(stepIds(tour.steps));
		expect(stepIds(resolveTourSteps(tour, TEAM_OFF))).toEqual(
			stepIds(tour.steps)
		);
	});

	it('advances on the learner action: click, click, the sent reply', () => {
		expect(
			tour.steps
				.filter((s) => s.advanceOn)
				.map((s) => [s.id, s.advanceOn])
		).toEqual([
			['open-enquiry', { type: 'click' }],
			['accept', { type: 'click' }],
			['reply', { type: 'event', name: PRACTICE_TOUR_EVENTS.messageSent }]
		]);
	});

	it('shows the lists on their own routes, the practice enquiries first', () => {
		expect(step('enquiries').route).toBe(PRACTICE_ENQUIRIES_ROUTE);
		expect(step('open-enquiry').route).toBe(PRACTICE_ENQUIRIES_ROUTE);
		expect(step('my-sessions').route).toBe(
			'/sessions/consultant/sessionView'
		);
		expect(step('archive').route).toBe(
			'/sessions/consultant/sessionView?sessionListTab=archive'
		);
		// The same routes and anchors as the watch-only Einführung.
		const watchOnly = Object.fromEntries(
			consultantWalkthroughTour.steps.map((s) => [s.id, s])
		);
		// The watch-only one lights the navigation icons instead; the
		// practice needs the lists, where its practice enquiry is.
		expect(step('my-sessions').route).toBe(watchOnly['my-sessions'].route);
		expect(step('archive').target).toBe(watchOnly.archive.target);
		expect(step('archive').route).toBe(watchOnly.archive.route);
	});

	it('offers no Back where the step before cannot be undone', () => {
		expect(tour.steps.filter((s) => s.hideBack).map((s) => s.id)).toEqual([
			'reply',
			'answered',
			'my-sessions'
		]);
	});

	it('is offered whatever the Träger flags say', () => {
		expect(isPracticeTourAvailable(tour, {})).toBe(true);
		expect(
			isPracticeTourAvailable(tour, {
				featureSupervisionEnabled: false,
				featureTeamDiscussionEnabled: false
			})
		).toBe(true);
	});

	it('says up front that this is an exercise, invented, and nothing is sent', () => {
		expect(de(step('intro').contentKey)).toMatch(
			/Übung.*erfunden.*nichts wird gesendet oder gespeichert/
		);
	});

	it('quotes the real labels "Anfrage annehmen", "Meine Beratungen" and "Archiv"', () => {
		expect(de(step('accept').contentKey)).toMatch(/„Anfrage annehmen“/);
		expect(de(step('accept').contentKey)).toMatch(/„Meine Beratungen“/);
		expect(de(step('archive').contentKey)).toMatch(/„Archiv“/);
		expect(de('enquiry.acceptButton.known')).toBe('Anfrage annehmen');
		expect(de('sessionList.view.archive.tab')).toBe('Archiv');
		expect(de('navigation.consultant.sessions.large')).toBe(
			'Meine Beratungen'
		);
	});

	it('ships its copy natively in every full locale, a sparse du-form overlay and two sentences at most', () => {
		bundledLocales.forEach(([locale, bundle]) => {
			keysOf(tour).forEach((key) => {
				if (locale !== 'de@informal') {
					expect(
						typeof resolveKey(bundle, key),
						`missing ${locale} key ${key}`
					).toBe('string');
				}
			});
			tour.steps.forEach((s) => {
				const text = resolveKey(bundle, s.contentKey);
				if (typeof text !== 'string') return;
				expect(
					text.split(/(?<=[.!?。።])\s+/).filter(Boolean).length,
					`${locale} ${s.contentKey}`
				).toBeLessThanOrEqual(2);
			});
		});
		keysOf(tour).forEach((key) => {
			const formal = de(key);
			const informal = resolveKey(deInformalTranslations, key);
			if (informal !== undefined) {
				expect(informal, `${key} duplicates de`).not.toBe(formal);
			}
			if (/\b(Sie|Ihr|Ihre|Ihren|Ihrem|Ihrer|Ihnen)\b/.test(formal)) {
				expect(
					typeof informal,
					`${key} is formal in de but has no du-form`
				).toBe('string');
			}
		});
	});

	it('retires the card "Übung: Anfrage annehmen" and its copy in every locale', () => {
		bundledLocales.forEach(([locale, bundle]) => {
			[
				'tour.practiceAccept',
				'practice.cards.summary',
				'practice.cards.title',
				'practice.cards.subtitle',
				'practice.cards.empty',
				'practice.cards.badge',
				'practice.cards.action'
			].forEach((key) =>
				expect(
					resolveKey(bundle, key),
					`${locale} still carries ${key}`
				).toBeUndefined()
			);
		});
		// The narrow-window hints stay: the Supervision card shows them.
		expect(de('practice.cards.windowHint')).toBeTruthy();
		expect(de('practice.cards.phoneHint')).toBeTruthy();
	});
});

describe('practiceSupervisionTour (FE#2545, Supervision)', () => {
	const tour = practiceSupervisionTour;
	const step = (id: string) => tour.steps.find((s) => s.id === id)!;
	const de = (key: string) => resolveKey(deTranslations, key) as string;

	it('keeps Supervision as its own hosted practice topic tour', () => {
		expect(tour.id).toBe('consultant-practice-supervision');
		// Version 2 (PO, 25 Nov): new for everyone, also who completed the
		// old card (version 1).
		expect(tour.version).toBe(2);
		expect(tour.titleKey).toBe('tour.supervision.title');
		expect(de(tour.titleKey)).toBe('Supervision');
		expect(practiceHostedTours).toContain(tour);
		// No watch-only explanation under the same id any more.
		expect(frontendTours.map((t) => t.id)).not.toContain(tour.id);
	});

	it('is a guided flow: not dismissible, a missing required control stops it', () => {
		expect(tour.dismissible).toBe(false);
		expect(tour.requiredTargetPolicy).toBe('stop');
	});

	it('walks the product owner story in order (2026-11-25)', () => {
		expect(tour.steps.map((s) => [s.id, s.target])).toEqual([
			['intro', ''],
			['open-enquiry', 'enquiry-list-item'],
			['accept', 'enquiry-accept-button'],
			['assigned', ''],
			['find', 'sessions-supervision-chip'],
			['open-panel', 'session-supervision-indicator'],
			['write', 'supervision-panel'],
			['same-access', 'supervision-panel'],
			['change', 'session-supervisor-add'],
			['calls', 'supervision-panel-calls'],
			['appointment', 'supervision-panel-menu'],
			['appointment-calendar', 'appointment-notice-add-to-calendar'],
			['done', '']
		]);
	});

	it('starts on the practice enquiry and acts with the real controls', () => {
		expect(step('open-enquiry').route).toBe(PRACTICE_ENQUIRIES_ROUTE);
		expect(step('open-enquiry').advanceOn).toEqual({ type: 'click' });
		expect(step('accept').advanceOn).toEqual({ type: 'click' });
		expect(step('open-panel').advanceOn).toEqual({ type: 'click' });
		expect(
			tour.steps
				.filter((s) => s.advanceOn?.type === 'event')
				.map((s) => [s.id, (s.advanceOn as { name: string }).name])
		).toEqual([
			['write', PRACTICE_TOUR_EVENTS.supervisionMessageSent],
			['change', PRACTICE_TOUR_EVENTS.supervisorReplaced],
			['appointment', PRACTICE_TOUR_EVENTS.supervisorAppointmentBooked]
		]);
	});

	it('offers no Back where the step before cannot be undone', () => {
		expect(step('assigned').hideBack).toBe(true);
		expect(step('same-access').hideBack).toBe(true);
		expect(step('calls').hideBack).toBe(true);
		// Keyboard users can reach the call buttons.
		expect(step('calls').interactive).toBe(true);
	});

	it('skips optional controls when the tenant does not offer them', () => {
		expect(tour.steps.filter((s) => s.optional).map((s) => s.id)).toEqual([
			'find',
			'calls',
			'appointment',
			'appointment-calendar'
		]);
	});

	it('quotes the real labels: "Supervision", "Supervisor verwalten", the booking entry', () => {
		expect(de(step('find').contentKey)).toMatch(/„Supervision“/);
		expect(de(step('change').contentKey)).toMatch(/„Supervisor verwalten“/);
		expect(de(step('change').contentKey)).toMatch(/„Wechseln“/);
		expect(de(step('appointment').contentKey)).toMatch(
			/„Termin mit Supervisor:in vereinbaren“/
		);
		// The labels themselves, so the copy cannot drift from them.
		expect(de('sessionHeader.supervisor.modal.title')).toBe(
			'Supervisor verwalten'
		);
		expect(de('managePeople.replace.action')).toBe('Wechseln');
		expect(de('supervision.panel.bookAppointment')).toBe(
			'Termin mit Supervisor:in vereinbaren'
		);
		expect(de('sessionList.toolbar.chips.supervision')).toBe('Supervision');
	});

	it('names the standing supervisor and the Admin panel in the intro, as text only', () => {
		const intro = de(step('intro').contentKey);
		expect(intro).toMatch(/Übung/);
		expect(intro).toMatch(/Admin/);
		expect(intro).not.toMatch(/https?:/);
	});

	it('is unavailable (no steps) when the Träger switched supervision off', () => {
		const off = { flags: { featureSupervisionEnabled: false } };
		expect(tour.when).toEqual({ flag: 'featureSupervisionEnabled' });
		expect(resolveTourSteps(tour, off)).toEqual([]);
		expect(isPracticeTourAvailable(tour, {})).toBe(true);
	});

	const SUPERVISION_CALL_FLAGS = [
		'featureCallsEnabled',
		'featureAudioCallsEnabled',
		'featureAudioCallsSupervisionChatsEnabled',
		'featureVideoCallsEnabled',
		'featureVideoCallsSupervisionChatsEnabled'
	] as const;
	const everyCombination = SUPERVISION_CALL_FLAGS.reduce<
		Array<Record<string, boolean>>
	>(
		(combinations, flag) =>
			combinations.flatMap((flags) => [
				{ ...flags, [flag]: true },
				{ ...flags, [flag]: false }
			]),
		[{}]
	);

	it.each(everyCombination.map((flags) => [JSON.stringify(flags), flags]))(
		'offers the call and booking steps only with an allowed medium: %s',
		(_name, flags) => {
			const ids = stepIds(resolveTourSteps(tour, { flags }));
			const allowsCall =
				flags.featureCallsEnabled &&
				((flags.featureAudioCallsEnabled &&
					flags.featureAudioCallsSupervisionChatsEnabled) ||
					(flags.featureVideoCallsEnabled &&
						flags.featureVideoCallsSupervisionChatsEnabled));
			expect(ids.includes('calls')).toBe(allowsCall);
			expect(ids.includes('appointment')).toBe(allowsCall);
			expect(ids.includes('appointment-calendar')).toBe(allowsCall);
			expect(ids).toHaveLength(allowsCall ? 13 : 10);
		}
	);

	it('lets optional writing, switching and booking be skipped without opening a separate perspective', () => {
		expect(step('write').skipTo).toBe('same-access');
		expect(tour.steps.every(({ perspective }) => !perspective)).toBe(true);
		expect(step('change').skipTo).toBe('calls');
		expect(step('appointment').skipTo).toBe('done');
		expect(step('appointment-calendar').interactive).toBe(true);
		expect(
			resolveTourSteps(tour, {
				flags: { featureCallsEnabled: false }
			}).find(({ id }) => id === 'change')?.skipTo
		).toBe('done');
	});

	it('keeps the one-on-one call keys out of the gate', () => {
		const ids = stepIds(
			resolveTourSteps(tour, {
				flags: {
					featureAudioCallsOneOnOneChatsEnabled: false,
					featureVideoCallsOneOnOneChatsEnabled: false
				}
			})
		);
		expect(ids).toContain('appointment');
	});
});

describe('practice Supervision tour copy', () => {
	const tour = practiceSupervisionTour;
	const both = [['practice', tour]] as const;

	it.each(both)(
		'%s: ships every key natively in every full locale',
		(_name, t) => {
			bundledLocales
				.filter(([locale]) => locale !== 'de@informal')
				.forEach(([locale, bundle]) => {
					keysOf(t).forEach((key) => {
						expect(
							typeof resolveKey(bundle, key),
							`missing ${locale} key ${key}`
						).toBe('string');
					});
				});
		}
	);

	it.each(both)(
		'%s: keeps the informal overlay sparse and complete where de says Sie',
		(_name, t) => {
			keysOf(t).forEach((key) => {
				const de = resolveKey(deTranslations, key) as string;
				const informal = resolveKey(deInformalTranslations, key);
				if (informal !== undefined) {
					expect(informal, `${key} duplicates de`).not.toBe(de);
				}
				if (/\b(Sie|Ihr|Ihre|Ihren|Ihrem|Ihrer|Ihnen)\b/.test(de)) {
					expect(
						typeof informal,
						`${key} is formal in de but has no du-form`
					).toBe('string');
				}
			});
		}
	);

	it('keeps practice step intros short (two sentences at most)', () => {
		bundledLocales.forEach(([locale, bundle]) => {
			tour.steps.forEach((s) => {
				const text = resolveKey(bundle, s.contentKey);
				if (typeof text !== 'string') return;
				const sentences = text
					.split(/(?<=[.!?。።])\s+/)
					.filter(Boolean);
				expect(
					sentences.length,
					`${locale} ${s.contentKey} has ${sentences.length} sentences`
				).toBeLessThanOrEqual(2);
			});
		});
	});

	it('says up front that this practice is invented and nothing is sent', () => {
		expect(
			resolveKey(deTranslations, tour.steps[0].contentKey) as string
		).toMatch(/Übung.*erfunden.*nichts wird gesendet oder gespeichert/);
	});

	it('retires the old card copy in every locale', () => {
		bundledLocales.forEach(([locale, bundle]) => {
			[
				'tour.practiceSupervision.step.addSupervisor',
				'tour.practiceSupervision.step.supervisorReply',
				'tour.practiceSupervision.step.standingAssignment',
				'tour.practiceSupervision.step.pickSupervisor',
				'practice.cards.summary.supervision'
			].forEach((key) =>
				expect(
					resolveKey(bundle, key),
					`${locale} still carries ${key}`
				).toBeUndefined()
			);
		});
	});
});

describe('practiceGroupCircleTour (FE#2545, Gesprächskreis anlegen)', () => {
	const tour = practiceGroupCircleTour;
	const step = (id: string) => tour.steps.find((s) => s.id === id)!;

	it('runs under the explanation tour id and version, without a card', () => {
		expect(tour.id).toBe(consultantGroupCircleTour.id);
		expect(tour.version).toBe(GROUP_CIRCLE_TOUR_VERSION);
		expect(tour.version).toBe(consultantGroupCircleTour.version);
		expect(practiceHostedTours).toContain(tour);
		expect(tour.when).toEqual(consultantGroupCircleTour.when);
	});

	it('is a guided flow: not dismissible, a missing required control stops it', () => {
		expect(tour.dismissible).toBe(false);
		expect(tour.requiredTargetPolicy).toBe('stop');
	});

	it('creates and opens a circle, prepares it in the Chat-Info, starts it, walks the practice call and ends it', () => {
		expect(tour.steps.map((s) => [s.id, s.target])).toEqual([
			['intro', ''],
			['create', 'groupchat-create-button'],
			['format', 'groupchat-format-circle'],
			['topic', 'groupchat-topic-picker'],
			['configure', 'groupchat-circle-settings'],
			['settings', 'groupchat-circle-create'],
			['open-circle', 'groupchat-list-item'],
			['info', 'session-menu-button'],
			['participants', 'groupchat-info-participants'],
			['invite', 'groupchat-info-invite'],
			['edit-open', 'groupchat-info-edit'],
			['edit', 'groupchat-circle-settings'],
			['edit-save', 'groupchat-circle-create'],
			['reopen', 'groupchat-list-item'],
			['start', 'groupchat-start-button'],
			['stage', 'practice-call-stage'],
			['mute', 'practice-call-mute'],
			['camera', 'practice-call-camera'],
			['minimise', 'practice-call-minimise'],
			['expand', 'practice-call-expand'],
			['leave', 'practice-call-leave'],
			['stop', 'session-menu-button'],
			['done', '']
		]);
	});

	it('opens the Chat-Info and "Chat-Einstellungen" by their routes, whichever control the counsellor used', () => {
		expect(step('info').advanceOn).toEqual({
			type: 'route',
			path: '/sessions/consultant/sessionView/:groupId/:sessionId/groupChatInfo'
		});
		expect(step('edit-open').advanceOn).toEqual({
			type: 'route',
			path: '/sessions/consultant/sessionView/:groupId/:sessionId/editGroupChat'
		});
	});

	it('explains participants and the invite actions without an action, the invite only where the Chat-Info offers it', () => {
		['participants', 'invite'].forEach((id) =>
			expect(step(id).advanceOn).toBeUndefined()
		);
		expect(step('invite').optional).toBe(true);
		expect(step('participants').optional).toBeFalsy();
	});

	it('lets the counsellor change the settings card, then waits for "Speichern" on its own step, like "Erstellen"', () => {
		// "Speichern" sits outside the spotlit card: the card step only
		// explains (Next), the next step points at the button itself.
		const edit = step('edit');
		expect(edit.id).toBe(PRACTICE_GROUP_CIRCLE_EDIT_STEP_ID);
		expect(edit.target).toBe('groupchat-circle-settings');
		expect(edit.interactive).toBe(true);
		expect(edit.advanceOn).toBeUndefined();
		const save = step('edit-save');
		expect(save.target).toBe('groupchat-circle-create');
		expect(save.advanceOn).toEqual({
			type: 'event',
			name: PRACTICE_TOUR_EVENTS.circleUpdated
		});
		// Back returns to the card.
		expect(save.hideBack).toBeFalsy();
		const ids = tour.steps.map((s) => s.id);
		expect(ids.indexOf('edit') + 1).toBe(ids.indexOf('edit-save'));
		expect(step('reopen').route).toBe('/sessions/consultant/sessionView');
	});

	it('edits before the start: "Bearbeiten" exists only while the circle is not running', () => {
		const ids = tour.steps.map((s) => s.id);
		expect(ids.indexOf('edit')).toBeLessThan(ids.indexOf('start'));
		expect(ids.indexOf('stop')).toBe(ids.length - 2);
		expect(ids.indexOf('leave') + 1).toBe(ids.indexOf('stop'));
	});

	it('ends on a done step of its own title, not the explanation tour\'s "Bereit"', () => {
		expect(step('done').titleKey).toBe(
			'tour.groupCircle.step.practiceDone.title'
		);
	});

	it('ends the circle with the real "Chat beenden" and waits until its success dialog is left', () => {
		expect(step('stop').advanceOn).toEqual({
			type: 'event',
			name: GROUP_CIRCLE_STOP_DIALOG_LEFT
		});
	});

	it('names every click of the flyout, the confirmation and the success dialog in the stop step; the done step names none', () => {
		const de = (key: string) => resolveKey(deTranslations, key) as string;
		const text = de(step('stop').contentKey);
		[
			'app.menu',
			'chatFlyout.stopGroupChat',
			'groupChat.stopChat.securityOverlay.button1Label'
		].forEach((key) => expect(text).toContain(`„${de(key)}“`));
		expect(text).toContain('⋮');
		// The stop step waits until the success dialog is left, so it names
		// the dialog's button (and the one not to press); the done step opens
		// after the dialog and names neither.
		const done = de(step('done').contentKey);
		[
			'groupChat.stopChat.successOverlay.button1Label',
			'groupChat.stopChat.successOverlay.button2Label'
		].forEach((key) => {
			expect(text).toContain(`„${de(key)}“`);
			expect(done).not.toContain(`„${de(key)}“`);
		});
		const info = de(step('info').contentKey);
		expect(info).toContain(`⋮ („${de('app.menu')}“)`);
		expect(info).toContain(`„${de('chatFlyout.groupChatInfo')}“`);
		expect(de(step('edit-open').contentKey)).toContain(
			`„${de('groupChat.info.settings.edit')}“`
		);
		expect(de(step('edit-open').contentKey)).toContain(
			`„${de('groupChat.info.settings.headline')}“`
		);
		expect(de(step('edit').contentKey)).toContain(
			`„${de('walkthrough.step.next')}“`
		);
		expect(de(step('edit-save').contentKey)).toContain(
			`„${de('groupChat.circle.saveLabel')}“`
		);
		const invite = de(step('invite').contentKey);
		expect(invite).toContain(`„${de('qrCode.link.text')}“`);
		expect(invite).toContain(`„${de('groupChat.copy.link.text')}“`);
	});

	it('advances on the learner action: the Chat-Info and edit routes and events, the start event, a click on each call control, then the stop event', () => {
		expect(
			tour.steps
				.filter((s) => s.advanceOn)
				.map((s) => [s.id, s.advanceOn])
		).toEqual([
			['create', { type: 'click' }],
			['topic', { type: 'event', name: GROUP_CIRCLE_SETTINGS_OPENED }],
			[
				'settings',
				{ type: 'event', name: PRACTICE_TOUR_EVENTS.circleCreated }
			],
			['open-circle', { type: 'click' }],
			[
				'info',
				{
					type: 'route',
					path: '/sessions/consultant/sessionView/:groupId/:sessionId/groupChatInfo'
				}
			],
			[
				'edit-open',
				{
					type: 'route',
					path: '/sessions/consultant/sessionView/:groupId/:sessionId/editGroupChat'
				}
			],
			[
				'edit-save',
				{ type: 'event', name: PRACTICE_TOUR_EVENTS.circleUpdated }
			],
			['reopen', { type: 'click' }],
			[
				'start',
				{ type: 'event', name: PRACTICE_TOUR_EVENTS.circleStarted }
			],
			['mute', { type: 'click' }],
			['camera', { type: 'click' }],
			['minimise', { type: 'click' }],
			['expand', { type: 'click' }],
			['leave', { type: 'click' }],
			['stop', { type: 'event', name: GROUP_CIRCLE_STOP_DIALOG_LEFT }]
		]);
	});

	it('keeps the real start button and its label: no second click on the header call button (D3, revised)', () => {
		expect(step('start').target).toBe('groupchat-start-button');
		expect(tour.steps.map((s) => s.target)).not.toContain(
			'groupchat-call-button'
		);
	});

	it('lets the counsellor fill the settings card before "Erstellen", and go back to it', () => {
		const configure = step('configure');
		expect(configure.advanceOn).toBeUndefined();
		expect(configure.interactive).toBe(true);
		expect(configure.optional).toBeFalsy();
		// "Erstellen" stays disabled without a Beratungsstelle: Back must
		// bring the counsellor to the card again.
		expect(step('settings').hideBack).toBeFalsy();
		const ids = tour.steps.map((s) => s.id);
		expect(ids.indexOf('configure') + 1).toBe(ids.indexOf('settings'));
	});

	it('keeps the format card and topic picker optional, like the explanation tour', () => {
		expect(tour.steps.filter((s) => s.optional).map((s) => s.id)).toEqual([
			'format',
			'topic',
			'invite'
		]);
	});

	it('offers no Back after an action that cannot be undone', () => {
		expect(tour.steps.filter((s) => s.hideBack).map((s) => s.id)).toEqual([
			'open-circle',
			'reopen',
			'stage',
			'expand',
			'leave',
			'stop',
			'done'
		]);
	});

	const STAGE_STEP_IDS = [
		'stage',
		'mute',
		'camera',
		'minimise',
		'expand',
		'leave'
	] as const;

	it.each([
		'featureCallsEnabled',
		'featureVideoCallsEnabled',
		'featureVideoCallsGroupChatsEnabled'
	])(
		'drops the call stage steps where %s is off: the start then opens no practice call',
		(flag) => {
			const ids = resolveTourSteps(tour, {
				flags: { [flag]: false }
			}).map((s) => s.id);
			for (const id of STAGE_STEP_IDS) expect(ids).not.toContain(id);
			expect(ids.slice(-3)).toEqual(['start', 'stop', 'done']);
		}
	);

	it('keeps the call stage steps while video calls in group chats are on or unset', () => {
		expect(resolveTourSteps(tour, { flags: {} }).map((s) => s.id)).toEqual(
			expect.arrayContaining([...STAGE_STEP_IDS])
		);
		expect(
			resolveTourSteps(tour, {
				flags: {
					featureCallsEnabled: true,
					featureVideoCallsEnabled: true,
					featureVideoCallsGroupChatsEnabled: true
				}
			}).map((s) => s.id)
		).toEqual(expect.arrayContaining([...STAGE_STEP_IDS]));
	});

	it('starts in the counsellor sessions, where "Erstellen" lives', () => {
		expect(step('create').route).toBe('/sessions/consultant/sessionView');
		expect(step('open-circle').route).toBe(
			'/sessions/consultant/sessionView'
		);
	});

	it('says up front that this is an exercise and nothing is real', () => {
		const de = (key: string) => resolveKey(deTranslations, key) as string;
		expect(de(tour.steps[0].contentKey)).toMatch(
			/Übung.*erfunden.*nichts wird gesendet oder gespeichert/
		);
	});

	it('keeps the new Chat-Info, edit and stop copy short and translated in every full locale', () => {
		const added = [
			'info',
			'participants',
			'invite',
			'edit-open',
			'edit',
			'edit-save',
			'reopen',
			'stop',
			'done'
		].map(step);
		bundledLocales
			.filter(([locale]) => locale !== 'de@informal')
			.forEach(([locale, bundle]) => {
				added.forEach((s) => {
					const text = resolveKey(bundle, s.contentKey) as string;
					expect(
						text.split(/(?<=[.!?。።])\s+/).filter(Boolean).length,
						`${locale} ${s.contentKey}`
					).toBeLessThanOrEqual(2);
					if (locale === 'en') return;
					[s.titleKey, s.contentKey].forEach((key) =>
						expect(
							resolveKey(bundle, key),
							`${locale} ${key} equals English`
						).not.toBe(resolveKey(enTranslations, key))
					);
				});
			});
		expect(
			resolveKey(enTranslations, step('participants').contentKey)
		).toMatch(/advice seeker/i);
	});

	it('ships its copy in every full locale and a sparse du-form overlay', () => {
		bundledLocales
			.filter(([locale]) => locale !== 'de@informal')
			.forEach(([locale, bundle]) => {
				keysOf(tour).forEach((key) => {
					expect(
						typeof resolveKey(bundle, key),
						`missing ${locale} key ${key}`
					).toBe('string');
				});
			});
		keysOf(tour).forEach((key) => {
			const de = resolveKey(deTranslations, key) as string;
			const informal = resolveKey(deInformalTranslations, key);
			if (informal !== undefined) {
				expect(informal, `${key} duplicates de`).not.toBe(de);
			}
			if (/\b(Sie|Ihr|Ihre|Ihren|Ihrem|Ihrer|Ihnen)\b/.test(de)) {
				expect(
					typeof informal,
					`${key} is formal in de but has no du-form`
				).toBe('string');
			}
		});
	});
});

describe('practiceCalendarTour (FE#2545, Kalender)', () => {
	const tour = practiceCalendarTour;
	const step = (id: string) => tour.steps.find((s) => s.id === id)!;

	it('keeps the existing calendar catalogue id and progress version', () => {
		expect(tour.id).toBe(consultantCalendarTour.id);
		expect(tour.version).toBe(CALENDAR_TOUR_VERSION);
		expect(tour.version).toBe(consultantCalendarTour.version);
		expect(practiceHostedTours).toContain(tour);
	});

	it('is a guided flow: not dismissible, a missing required control stops it', () => {
		expect(tour.dismissible).toBe(false);
		expect(tour.requiredTargetPolicy).toBe('stop');
	});

	it('runs the whole counsellor flow: panel, appointment, its call, Terminlink, cancellation, Sperrzeit, lunch break, absence, week view, automatic confirmation', () => {
		expect(tour.steps.map((s) => [s.id, s.target])).toEqual([
			['intro', ''],
			['nav', 'nav-calendar'],
			['overview', 'calendar-view-switch'],
			['appointment-open', 'calendar-create'],
			['appointment-conversation', 'calendar-appointment-conversation'],
			['appointment-time', 'calendar-appointment-time'],
			['appointment-kind', 'calendar-appointment-kind'],
			['appointment', 'calendar-appointment-form'],
			['call', 'calendar-upcoming'],
			['invitation-open', 'calendar-create'],
			['invitation', 'calendar-appointment-form'],
			['cancel', 'calendar-upcoming'],
			['blocker', 'calendar-create'],
			['pause', 'calendar-settings'],
			['absence', 'calendar-create'],
			['week', 'calendar-view-switch'],
			['auto-accept', 'calendar-settings'],
			['done', '']
		]);
	});

	it("shows the call on the advice seeker's phone from the call step", () => {
		expect(step('call').perspective).toEqual([
			'asker-appointment-video',
			'asker-appointment-join',
			'asker-appointment-changes'
		]);
		expect(step('call').advanceOn).toBeUndefined();
	});

	it('shows the form once it exists, then waits for each saved result in practice', () => {
		expect(
			tour.steps
				.filter((s) => s.advanceOn)
				.map((s) => [s.id, s.advanceOn])
		).toEqual([
			['nav', { type: 'click' }],
			[
				'appointment-open',
				{ type: 'target', target: 'calendar-appointment-form' }
			],
			[
				'appointment',
				{
					type: 'event',
					name: PRACTICE_TOUR_EVENTS.calendarAppointmentCreated
				}
			],
			[
				'invitation-open',
				{ type: 'target', target: 'calendar-appointment-form' }
			],
			[
				'invitation',
				{
					type: 'event',
					name: PRACTICE_TOUR_EVENTS.calendarInvitationCreated
				}
			],
			[
				'cancel',
				{
					type: 'event',
					name: PRACTICE_TOUR_EVENTS.calendarAppointmentCancelled
				}
			],
			[
				'blocker',
				{
					type: 'event',
					name: PRACTICE_TOUR_EVENTS.calendarBlockerCreated
				}
			],
			[
				'pause',
				{
					type: 'event',
					name: PRACTICE_TOUR_EVENTS.calendarPauseSaved
				}
			],
			[
				'absence',
				{
					type: 'event',
					name: PRACTICE_TOUR_EVENTS.calendarAbsenceSaved
				}
			],
			[
				'auto-accept',
				{
					type: 'event',
					name: PRACTICE_TOUR_EVENTS.calendarAutoAcceptOn
				}
			]
		]);
	});

	it('does not send Back to a completed form or a cancelled entry', () => {
		expect(tour.steps.filter((s) => s.hideBack).map((s) => s.id)).toEqual([
			'call',
			'cancel',
			'blocker'
		]);
	});

	it('shows where to click before routing the rest of the exercise to "Meine Termine"', () => {
		expect(step('nav').route).toBeUndefined();
		tour.steps
			.filter((s) => s.target && s.id !== 'nav')
			.forEach((s) => expect(s.route).toBe('/booking/events'));
	});

	it('drops the Terminlink step where the Träger switched video invitations off', () => {
		const ids = (flags: Record<string, unknown>) =>
			stepIds(resolveTourSteps(tour, { flags }));
		expect(ids({})).toContain('invitation');
		expect(ids({ featureDirectInviteVideoEnabled: false })).toEqual([
			'intro',
			'nav',
			'overview',
			'appointment-open',
			'appointment-conversation',
			'appointment-time',
			'appointment-kind',
			'appointment',
			'call',
			'cancel',
			'blocker',
			'pause',
			'absence',
			'week',
			'auto-accept',
			'done'
		]);
		expect(step('appointment').when).toBeUndefined();
	});

	it('says up front that this is an exercise and nothing is real', () => {
		const de = (key: string) => resolveKey(deTranslations, key) as string;
		expect(de(tour.steps[0].contentKey)).toMatch(
			/Übung.*erfunden.*nichts wird gesendet oder gespeichert/
		);
	});

	it('names the real controls in its German copy', () => {
		const de = (key: string) => resolveKey(deTranslations, key) as string;
		expect(de(step('invitation').contentKey)).toContain(
			resolveKey(deTranslations, 'directInvitation.dialog.inviteOthers')
		);
		expect(de(step('cancel').contentKey)).toContain(
			resolveKey(deTranslations, 'calendar.upcoming')
		);
		expect(de(step('auto-accept').contentKey)).toContain(
			resolveKey(deTranslations, 'calendar.consultationHours.autoAccept')
		);
		expect(de(step('pause').contentKey)).toContain(
			resolveKey(deTranslations, 'calendar.workingHours.title')
		);
		expect(de(step('pause').contentKey)).toContain(
			resolveKey(deTranslations, 'calendar.workingHours.break')
		);
		expect(de(step('absence').contentKey)).toContain(
			resolveKey(deTranslations, 'calendar.dialog.tabs.absence')
		);
		expect(de(step('absence').contentKey)).toContain(
			resolveKey(deTranslations, 'calendar.absence.save')
		);
		expect(de(step('week').contentKey)).toContain(
			resolveKey(deTranslations, 'calendar.views.week')
		);
		// The step asks for the view switch: keyboard users must reach it
		// past the tour card, and Next stays.
		expect(step('week').interactive).toBe(true);
		expect(step('week').advanceOn).toBeUndefined();
		expect(de(step('call').contentKey)).toContain(
			resolveKey(deTranslations, 'practice.preview.heading.asker')
		);
	});

	it('ships its copy in every full locale, two sentences at most, and a sparse du-form overlay', () => {
		bundledLocales
			.filter(([locale]) => locale !== 'de@informal')
			.forEach(([locale, bundle]) => {
				keysOf(tour).forEach((key) => {
					expect(
						typeof resolveKey(bundle, key),
						`missing ${locale} key ${key}`
					).toBe('string');
				});
			});
		bundledLocales.forEach(([locale, bundle]) =>
			tour.steps.forEach((s) => {
				const text = resolveKey(bundle, s.contentKey);
				if (typeof text !== 'string') return;
				expect(
					text.split(/(?<=[.!?。።])\s+/).filter(Boolean).length,
					`${locale} ${s.contentKey}`
				).toBeLessThanOrEqual(2);
			})
		);
		keysOf(tour).forEach((key) => {
			const de = resolveKey(deTranslations, key) as string;
			const informal = resolveKey(deInformalTranslations, key);
			if (informal !== undefined) {
				expect(informal, `${key} duplicates de`).not.toBe(de);
			}
			if (/\b(Sie|Ihr|Ihre|Ihren|Ihrem|Ihrer|Ihnen)\b/.test(de)) {
				expect(
					typeof informal,
					`${key} is formal in de but has no du-form`
				).toBe('string');
			}
		});
	});
});

describe('practiceTimelineTour (FE#2545, Zeitstrahl und Entwürfe)', () => {
	const tour = practiceTimelineTour;
	const step = (id: string) => tour.steps.find((s) => s.id === id)!;
	const de = (key: string) => resolveKey(deTranslations, key) as string;

	it('runs under the explanation tour id and its bumped version, without a card', () => {
		expect(tour.id).toBe(consultantTimelineTour.id);
		expect(TIMELINE_TOUR_VERSION).toBe(2);
		expect(tour.version).toBe(TIMELINE_TOUR_VERSION);
		expect(consultantTimelineTour.version).toBe(TIMELINE_TOUR_VERSION);
		expect(practiceHostedTours).toContain(tour);
		expect(tour.titleKey).toBe(consultantTimelineTour.titleKey);
		expect(tour.summaryKey).toBe(consultantTimelineTour.summaryKey);
	});

	it('is a guided flow: not dismissible, a missing required control stops it', () => {
		expect(tour.dismissible).toBe(false);
		expect(tour.requiredTargetPolicy).toBe('stop');
	});

	it('reads the new activity, marks it read, opens an entry, finds the draft and sends it', () => {
		expect(tour.steps.map((s) => [s.id, s.target])).toEqual([
			['intro', ''],
			['timeline', 'timeline-page'],
			['mark-all-read', 'timeline-mark-all-read'],
			['open-entry', 'timeline-entry'],
			['drafts-filter', 'timeline-chip-drafts'],
			['open-draft', 'timeline-draft-entry'],
			['continue', 'timeline-open-action'],
			['send', 'session-composer'],
			['done', '']
		]);
	});

	it('moves on with the real control: a click, and the sent message for the send', () => {
		expect(
			tour.steps
				.filter((s) => s.advanceOn)
				.map((s) => [s.id, s.advanceOn])
		).toEqual([
			['mark-all-read', { type: 'click' }],
			['open-entry', { type: 'click' }],
			['drafts-filter', { type: 'click' }],
			['open-draft', { type: 'click' }],
			['continue', { type: 'click' }],
			['send', { type: 'event', name: PRACTICE_TOUR_EVENTS.messageSent }]
		]);
	});

	it('works in the Zeitstrahl until the draft opens its conversation', () => {
		[
			'timeline',
			'mark-all-read',
			'open-entry',
			'drafts-filter',
			'open-draft',
			'continue'
		].forEach((id) => expect(step(id).route, id).toBe('/notifications'));
		expect(step('send').route).toBeUndefined();
		expect(step('send').hideBack).toBe(true);
	});

	it('skips only the drafts chip, which the display filter can hide', () => {
		expect(tour.steps.filter((s) => s.optional).map((s) => s.id)).toEqual([
			'drafts-filter'
		]);
		expect(stepIds(resolveTourSteps(tour))).toHaveLength(9);
	});

	it('says up front that this is an exercise and nothing is real', () => {
		expect(de(tour.steps[0].contentKey)).toMatch(
			/Übung.*erfunden.*nichts wird gesendet oder gespeichert/
		);
	});

	it('names the real controls in its German copy', () => {
		expect(de(step('mark-all-read').contentKey)).toContain(
			resolveKey(deTranslations, 'notifications.center.markAllRead')
		);
		expect(de(step('continue').contentKey)).toContain(
			resolveKey(deTranslations, 'notifications.center.open')
		);
		expect(de(step('send').contentKey)).toContain(
			resolveKey(deTranslations, 'enquiry.write.input.button.title')
		);
	});

	it('ships its copy in every full locale, two sentences at most, and a sparse du-form overlay', () => {
		bundledLocales
			.filter(([locale]) => locale !== 'de@informal')
			.forEach(([locale, bundle]) => {
				keysOf(tour).forEach((key) => {
					expect(
						typeof resolveKey(bundle, key),
						`missing ${locale} key ${key}`
					).toBe('string');
				});
			});
		bundledLocales.forEach(([locale, bundle]) =>
			tour.steps.forEach((s) => {
				const text = resolveKey(bundle, s.contentKey);
				if (typeof text !== 'string') return;
				expect(
					text.split(/(?<=[.!?。።])\s+/).filter(Boolean).length,
					`${locale} ${s.contentKey}`
				).toBeLessThanOrEqual(2);
			})
		);
		keysOf(tour).forEach((key) => {
			const text = resolveKey(deTranslations, key) as string;
			const informal = resolveKey(deInformalTranslations, key);
			if (informal !== undefined) {
				expect(informal, `${key} duplicates de`).not.toBe(text);
			}
			if (/\b(Sie|Ihr|Ihre|Ihren|Ihrem|Ihrer|Ihnen)\b/.test(text)) {
				expect(
					typeof informal,
					`${key} is formal in de but has no du-form`
				).toBe('string');
			}
		});
	});
});

describe('practiceLiveChatTour (FE#2545)', () => {
	const step = (id: string) =>
		practiceLiveChatTour.steps.find((s) => s.id === id)!;

	it('switches availability on before the queue', () => {
		expect(stepIds(practiceLiveChatTour.steps)).toEqual([
			'intro',
			'availability',
			'queue',
			'open-request',
			'accept',
			'reply',
			'end',
			'sidebar-preference',
			'sidebar-control',
			'done'
		]);
	});

	it('ends the chat with the real "Chat beenden" through the menu button, and offers no Back after it', () => {
		const end = step('end');
		expect(end.target).toBe('session-menu-button');
		expect(end.advanceOn).toEqual({
			type: 'event',
			name: LIVE_CHAT_END_DIALOG_LEFT
		});
		expect(step('done').hideBack).toBe(true);
		const de = (key: string) => resolveKey(deTranslations, key) as string;
		const text = de(end.contentKey);
		[
			'app.menu',
			// The counsellor's row (the guest's reads "Konto löschen", 3 Dec 2026).
			'sessionHeader.anonymous.endChat.consultant.label',
			'sessionHeader.anonymous.endChat.consultant.confirm.buttonConfirm'
		].forEach((key) => expect(text).toContain(`„${de(key)}“`));
		expect(text).toContain('⋮');
		// The end step waits until the "Chat beendet" dialog is left, so it
		// names the dialog's button; the done step opens after the dialog.
		const closeLabel = `„${de('sessionHeader.anonymous.endChat.consultant.success.buttonClose')}“`;
		expect(text).toContain(closeLabel);
		expect(de(step('done').contentKey)).not.toContain(closeLabel);
	});

	it('ships the end and done copy in every full locale, two sentences at most, du-form in the overlay', () => {
		const keys = [
			step('end').titleKey,
			step('end').contentKey,
			step('done').titleKey,
			step('done').contentKey
		];
		bundledLocales
			.filter(([locale]) => locale !== 'de@informal')
			.forEach(([locale, bundle]) => {
				keys.forEach((key) =>
					expect(
						typeof resolveKey(bundle, key),
						`missing ${locale} key ${key}`
					).toBe('string')
				);
				[step('end').contentKey, step('done').contentKey].forEach(
					(key) =>
						expect(
							(resolveKey(bundle, key) as string)
								.split(/(?<=[.!?。።])\s+/)
								.filter(Boolean).length,
							`${locale} ${key}`
						).toBeLessThanOrEqual(2)
				);
				if (locale !== 'en') {
					keys.forEach((key) =>
						expect(
							resolveKey(bundle, key),
							`${locale} ${key} equals English`
						).not.toBe(resolveKey(enTranslations, key))
					);
				}
			});
		[step('end').contentKey, step('done').contentKey].forEach((key) => {
			expect(resolveKey(deTranslations, key)).toMatch(/\b(Sie|Ihr)\b/);
			expect(typeof resolveKey(deInformalTranslations, key)).toBe(
				'string'
			);
		});
	});

	it('starts with the profile switch and waits for practice availability', () => {
		const availability = step('availability');
		expect(availability.route).toBe(PRACTICE_LIVE_CHAT_SETTINGS_ROUTE);
		expect(availability.target).toBe('livechat-availability-control');
		expect(availability.optional).toBeFalsy();
		expect(availability.advanceOn).toEqual({
			type: 'event',
			name: PRACTICE_TOUR_EVENTS.liveChatAvailable
		});
	});

	it('lets the counsellor skip the menu-bar preference or see its result in the rail', () => {
		const preference = step('sidebar-preference');
		expect(preference).toMatchObject({
			route: PRACTICE_LIVE_CHAT_SETTINGS_ROUTE,
			target: 'livechat-sidebar-preference',
			skipTo: 'done',
			advanceOn: {
				type: 'event',
				name: PRACTICE_TOUR_EVENTS.liveChatSidebarEnabled
			}
		});
		expect(step('sidebar-control').target).toBe(
			'livechat-availability-toggle'
		);
		for (const [locale, bundle] of bundledLocales) {
			for (const key of [
				preference.contentKey,
				step('sidebar-control').contentKey
			]) {
				expect(
					typeof resolveKey(bundle, key),
					`${locale}: ${key}`
				).toBe('string');
			}
		}
	});

	it('goes on where switching on lands: the queue with the live-chat filter on', () => {
		expect(PRACTICE_LIVE_CHAT_QUEUE_ROUTE).toBe(LIVE_CHAT_QUEUE_PATH);
		expect(step('queue').route).toBe(PRACTICE_LIVE_CHAT_QUEUE_ROUTE);
		// The filter is already on: a click would switch it off.
		expect(step('queue').advanceOn).toBeUndefined();
		expect(step('open-request').route).toBe(PRACTICE_LIVE_CHAT_QUEUE_ROUTE);
	});

	it('ships the availability copy in every full locale, du-form in the overlay only', () => {
		const { titleKey, contentKey } = step('availability');
		bundledLocales
			.filter(([locale]) => locale !== 'de@informal')
			.forEach(([locale, bundle]) => {
				[titleKey, contentKey].forEach((key) =>
					expect(
						typeof resolveKey(bundle, key),
						`missing ${locale} key ${key}`
					).toBe('string')
				);
			});
		expect(resolveKey(deTranslations, contentKey)).toMatch(/\bSie\b/);
		expect(resolveKey(deInformalTranslations, titleKey)).toBeUndefined();
		expect(resolveKey(deInformalTranslations, contentKey)).toMatch(
			/\bdein\b/i
		);
	});
});

describe('practice tour wiring', () => {
	// Anchors are rendered by components that this unit test cannot mount, so
	// it reads the sources: a renamed or removed anchor must break here, not in
	// front of a learner.
	const componentSources = globSync('src/components/**/*.{ts,tsx}', {
		ignore: [
			'**/*.test.*',
			'**/*.stories.*',
			'src/components/productTour/**'
		]
	})
		// The navigation renders `nav-<slug>` from this map (FE#2340); it is
		// the one productTour file that holds rendered anchors, not tours.
		.concat('src/components/productTour/tourCatalogue.ts')
		// The practice call (FE#2545 D3) names its anchors in one place; the
		// test below checks that its stage renders each of them.
		.concat('src/practice/practiceCallTargets.ts')
		.map((path) => readFileSync(path, 'utf8'));

	it('the practice call stage renders every practice call anchor', () => {
		const stage = readFileSync(
			'src/practice/PracticeCallStage.tsx',
			'utf8'
		);
		Object.keys(PRACTICE_CALL_TARGETS).forEach((key) => {
			expect(stage, key).toContain(`PRACTICE_CALL_TARGETS.${key}`);
		});
	});

	const targetsOf = (tour: TourDefinition): string[] =>
		tour.steps.flatMap((step) => {
			const clickTarget =
				step.advanceOn?.type === 'click'
					? (step.advanceOn.target ?? step.target)
					: undefined;
			return [step.target, clickTarget].filter(Boolean) as string[];
		});

	it.each(practiceHostedTours.map((t) => [t.id, t] as const))(
		'%s: every target and click target exists in a component',
		(_id, tour) => {
			targetsOf(tour).forEach((anchor) => {
				expect(
					componentSources.some(
						(source) =>
							source.includes(`'${anchor}'`) ||
							source.includes(`"${anchor}"`)
					),
					`no component renders the anchor ${anchor}`
				).toBe(true);
			});
		}
	);

	it.each(practiceHostedTours.map((t) => [t.id, t] as const))(
		'%s: a click step has something to click',
		(_id, tour) => {
			tour.steps
				.filter((s) => s.advanceOn?.type === 'click')
				.forEach((step) => {
					const target =
						(step.advanceOn as { target?: string }).target ??
						step.target;
					expect(
						target,
						`click step ${step.id} has no target`
					).toBeTruthy();
				});
		}
	);

	it.each(practiceHostedTours.map((t) => [t.id, t] as const))(
		'%s: every event step waits for a named practice event',
		(_id, tour) => {
			const known = [
				...Object.values(PRACTICE_TOUR_EVENTS),
				// Emitted by the circle settings themselves (FE#2545).
				GROUP_CIRCLE_SETTINGS_OPENED,
				// Emitted when the success dialog after an end is left.
				LIVE_CHAT_END_DIALOG_LEFT,
				GROUP_CIRCLE_STOP_DIALOG_LEFT
			] as string[];
			tour.steps
				.filter((s) => s.advanceOn?.type === 'event')
				.forEach((step) => {
					expect(known).toContain(
						(step.advanceOn as { name: string }).name
					);
				});
		}
	);
});

describe('practiceTeamDiscussionTour (Teamberatung)', () => {
	const tour = practiceTeamDiscussionTour;
	const step = (id: string) => tour.steps.find((s) => s.id === id)!;
	const de = (key: string) => resolveKey(deTranslations, key) as string;

	it('is a practice-only consultant topic tour of its own, version 1', () => {
		expect(tour.id).toBe('consultant-team-discussion');
		expect(tour.id).toBe(TEAM_DISCUSSION_TOUR_ID);
		expect(tour.version).toBe(1);
		expect(TEAM_DISCUSSION_TOUR_VERSION).toBe(1);
		expect(tour.audiences).toEqual(['consultant']);
		expect(tour.surface).toBe('frontend');
		expect(tour.dismissible).toBe(false);
		expect(tour.requiredTargetPolicy).toBe('stop');
		// The guard may store its progress (the UserService allowlist must
		// carry it as well).
		expect([...PRACTICE_TOUR_IDS]).toContain(tour.id);
		expect(practiceHostedTours).toContain(tour);
		expect(frontendTours.map((t) => t.id)).not.toContain(tour.id);
	});

	it('pulls the team into an open enquiry and never accepts it', () => {
		expect(
			tour.steps.map((s) => [
				s.id,
				s.target,
				s.advanceOn?.type === 'event'
					? s.advanceOn.name
					: (s.advanceOn?.type ?? null)
			])
		).toEqual([
			['intro', '', null],
			['open-enquiry', 'enquiry-list-item', 'click'],
			[
				'switch-on',
				'session-menu-button',
				PRACTICE_TOUR_EVENTS.teamChatSwitchedOn
			],
			['panel', 'team-discussion-panel', null],
			[
				'write',
				'team-discussion-panel',
				PRACTICE_TOUR_EVENTS.teamMessageSent
			],
			['reply', 'team-discussion-panel', null],
			['participants', 'team-panel-participants', null],
			['calls', 'team-panel-calls', null],
			['notify', 'team-discussion-panel', null],
			[
				'switch-off',
				'session-menu-button',
				PRACTICE_TOUR_EVENTS.teamChatSwitchedOff
			],
			['done', '', null]
		]);
		expect(step('open-enquiry').route).toBe(PRACTICE_ENQUIRIES_ROUTE);
		// Accepting closes the team chat (ADR-016): no step points at it.
		expect(tour.steps.map((s) => s.target)).not.toContain(
			'enquiry-accept-button'
		);
	});

	it('starts and ends centered, and offers no Back after a switch or a send', () => {
		expect(step('intro').placement).toBe('center');
		expect(step('done').placement).toBe('center');
		expect(tour.steps.filter((s) => s.hideBack).map((s) => s.id)).toEqual([
			'panel',
			'reply',
			'done'
		]);
	});

	it('lets the call buttons be used (simulated) and skips only the avatar stack where it is missing', () => {
		expect(step('calls').interactive).toBe(true);
		expect(step('calls').advanceOn).toBeUndefined();
		expect(tour.steps.filter((s) => s.optional).map((s) => s.id)).toEqual([
			'participants'
		]);
	});

	it('is unavailable (no steps) where the Träger switched the team chat off', () => {
		expect(tour.when).toEqual({ flag: 'featureTeamDiscussionEnabled' });
		expect(resolveTourSteps(tour, TEAM_OFF)).toEqual([]);
		expect(isPracticeTourAvailable(tour, {})).toBe(true);
		expect(stepIds(resolveTourSteps(tour))).toHaveLength(11);
	});

	it('quotes the real labels, so the copy cannot drift from them', () => {
		const label = (key: string) => `„${de(key)}“`;
		expect(de(step('switch-on').contentKey)).toContain(label('app.menu'));
		expect(de(step('switch-on').contentKey)).toContain(
			label('teamDiscussion.switchOn.menu')
		);
		expect(de(step('switch-off').contentKey)).toContain(
			label('teamDiscussion.switchOff.menu')
		);
		expect(de(step('switch-off').contentKey)).toContain(
			label('teamDiscussion.switchOff.confirm.confirm')
		);
		expect(de(step('panel').contentKey)).toContain(
			label('chatStage.panel.team.onlyMarker')
		);
		expect(de(step('notify').contentKey)).toContain(
			label('notification.eventNotice.mention.title')
		);
		expect(de(step('notify').contentKey)).toContain(
			label('notification.eventNotice.mention.open')
		);
		expect(de(step('write').contentKey)).toContain(
			de('practiceScript.cast.colleague')
		);
	});

	it('is named after the panel it opens, in every full locale', () => {
		bundledLocales
			.filter(([locale]) => locale !== 'de@informal')
			.forEach(([locale, bundle]) => {
				expect(resolveKey(bundle, tour.titleKey), locale).toBe(
					resolveKey(bundle, 'chatStage.panel.team.title')
				);
			});
	});

	it('says up front that this practice is invented and nothing is sent', () => {
		expect(de(step('intro').contentKey)).toMatch(
			/Übung.*erfunden.*nichts wird gesendet oder gespeichert/
		);
	});

	it('ships its copy in every full locale, two sentences at most, and a sparse du-form overlay', () => {
		bundledLocales
			.filter(([locale]) => locale !== 'de@informal')
			.forEach(([locale, bundle]) => {
				keysOf(tour).forEach((key) => {
					expect(
						typeof resolveKey(bundle, key),
						`missing ${locale} key ${key}`
					).toBe('string');
				});
			});
		bundledLocales.forEach(([locale, bundle]) =>
			tour.steps.forEach((s) => {
				const text = resolveKey(bundle, s.contentKey);
				if (typeof text !== 'string') return;
				expect(
					text.split(/(?<=[.!?。።])\s+/).filter(Boolean).length,
					`${locale} ${s.contentKey}`
				).toBeLessThanOrEqual(2);
			})
		);
		keysOf(tour).forEach((key) => {
			const deText = resolveKey(deTranslations, key) as string;
			const informal = resolveKey(deInformalTranslations, key);
			if (informal !== undefined) {
				expect(informal, `${key} duplicates de`).not.toBe(deText);
			}
			if (/\b(Sie|Ihr|Ihre|Ihren|Ihrem|Ihrer|Ihnen)\b/.test(deText)) {
				expect(
					typeof informal,
					`${key} is formal in de but has no du-form`
				).toBe('string');
			}
		});
	});

	it('says "advice seeker" in English, never "help seeker"', () => {
		const english = keysOf(tour)
			.map((key) => resolveKey(enTranslations, key) as string)
			.join(' ');
		expect(english).toMatch(/advice seeker/);
		expect(english).not.toMatch(/help seeker/i);
	});
});
