import { describe, expect, it } from 'vite-plus/test';
import deTranslations from '../../resources/i18n/de/common.json';
import deInformalTranslations from '../../resources/i18n/de@informal/common.json';
import enTranslations from '../../resources/i18n/en/common.json';
import frTranslations from '../../resources/i18n/fr/common.json';
import ruTranslations from '../../resources/i18n/ru/common.json';
import tiTranslations from '../../resources/i18n/ti/common.json';
import trTranslations from '../../resources/i18n/tr/common.json';
import {
	consultantMailCounsellingTour,
	consultantWalkthroughTour,
	frontendTours,
	INTRO_PRACTICE_POINTER_CONTENT_KEY
} from './tourDefinitions';

const resolveKey = (bundle: object, key: string): unknown =>
	key.split('.').reduce<any>((node, part) => node?.[part], bundle);

// Every locale ships in the bundle and falls back to `de` (src/i18n.ts
// fallbackLng). A tour key must resolve in the locale itself or in the
// fallback — otherwise the tooltip silently shows the raw key.
const bundledLocales: Array<[string, object]> = [
	['de', deTranslations],
	['de@informal', deInformalTranslations],
	['en', enTranslations],
	['fr', frTranslations],
	['ru', ruTranslations],
	['ti', tiTranslations],
	['tr', trTranslations]
];

const resolvesWithFallback = (bundle: object, key: string): boolean =>
	typeof resolveKey(bundle, key) === 'string' ||
	typeof resolveKey(deTranslations, key) === 'string';

describe('consultantWalkthroughTour', () => {
	it.each(bundledLocales)(
		'resolves the practice pointer of the last step in %s (FE#2545)',
		(_locale, bundle) => {
			expect(
				resolvesWithFallback(bundle, INTRO_PRACTICE_POINTER_CONTENT_KEY)
			).toBe(true);
		}
	);

	it('keeps the plain text in the pointer and adds one sentence (de)', () => {
		const plain = resolveKey(deTranslations, 'walkthrough.step.6.intro');
		expect(
			resolveKey(deTranslations, INTRO_PRACTICE_POINTER_CONTENT_KEY)
		).toBe(
			`${plain} <br /><br /> Am Computer können Sie das unter Hilfe → Rundgänge auch üben.`
		);
	});

	it('is the Einführung, version 3 with the high-level points (Frank, 2026-12-01)', () => {
		expect(consultantWalkthroughTour.id).toBe('consultant-walkthrough');
		// Version 3 shows as new to who finished version 2.
		expect(consultantWalkthroughTour.version).toBe(3);
		expect(consultantWalkthroughTour.surface).toBe('frontend');
		expect(consultantWalkthroughTour.audiences).toEqual(['consultant']);
		expect(consultantWalkthroughTour.steps.map((s) => s.id)).toEqual([
			'intro',
			'enquiries',
			'my-sessions',
			'search',
			'view',
			'create',
			'archive',
			'calendar',
			'profile'
		]);
	});

	it("lights each area's own icon in the navigation", () => {
		const target = (id: string) =>
			consultantWalkthroughTour.steps.find((s) => s.id === id)?.target;
		expect(target('enquiries')).toBe('nav-enquiries');
		expect(target('my-sessions')).toBe('nav-sessions');
		expect(target('calendar')).toBe('nav-calendar');
	});

	it('opens every step on its own page', () => {
		const routes = consultantWalkthroughTour.steps.map((s) => s.route);
		expect(routes).toEqual([
			undefined,
			'/sessions/consultant/sessionPreview',
			'/sessions/consultant/sessionView',
			'/sessions/consultant/sessionView',
			'/sessions/consultant/sessionView',
			'/sessions/consultant/sessionView',
			'/sessions/consultant/sessionView?sessionListTab=archive',
			'/booking/events',
			'/profile/allgemeines'
		]);
	});

	it('positions tooltips inside the fixed-viewport app layout', () => {
		const placements = consultantWalkthroughTour.steps.map(
			(s) => s.placement
		);
		// Navigation icons sit on the left edge, the toolbar at the top; the
		// profile step is overlay-centered.
		expect(placements).toEqual([
			'center',
			'right',
			'right',
			'bottom',
			'bottom',
			'bottom',
			'bottom',
			'right',
			'center'
		]);
	});

	it('skips only the steps whose control a counsellor may not have', () => {
		expect(
			consultantWalkthroughTour.steps
				.filter((s) => s.optional)
				.map((s) => s.id)
		).toEqual(['view', 'create', 'calendar']);
	});

	it('opens with a centered step and anchors the rest on semantic targets', () => {
		const [intro, ...anchored] = consultantWalkthroughTour.steps;
		expect(intro.target).toBe('');
		expect(intro.placement).toBe('center');
		anchored.forEach((step) => {
			expect(step.target).not.toBe('');
			expect(step.target).toMatch(/^[a-z0-9-]+$/);
		});
	});

	it('uses only i18n keys that exist in the German and English bundles', () => {
		consultantWalkthroughTour.steps.forEach((step) => {
			[step.titleKey, step.contentKey].forEach((key) => {
				expect(
					typeof resolveKey(deTranslations, key),
					`missing DE key ${key}`
				).toBe('string');
				expect(
					typeof resolveKey(enTranslations, key),
					`missing EN key ${key}`
				).toBe('string');
			});
		});
		[
			consultantWalkthroughTour.titleKey,
			consultantWalkthroughTour.summaryKey
		].forEach((key) => {
			expect(
				typeof resolveKey(deTranslations, key),
				`missing DE key ${key}`
			).toBe('string');
			expect(
				typeof resolveKey(enTranslations, key),
				`missing EN key ${key}`
			).toBe('string');
		});
	});
});

describe('consultantMailCounsellingTour', () => {
	it('is registered for consultants with six migration-framed steps', () => {
		expect(consultantMailCounsellingTour.id).toBe(
			'consultant-mail-counselling'
		);
		expect(consultantMailCounsellingTour.version).toBe(1);
		expect(consultantMailCounsellingTour.surface).toBe('frontend');
		expect(consultantMailCounsellingTour.audiences).toEqual(['consultant']);
		expect(consultantMailCounsellingTour.steps.map((s) => s.id)).toEqual([
			'whats-new',
			'enquiries',
			'accepting',
			'my-sessions',
			'composer',
			'archive'
		]);
	});

	it('explains writing without highlighting an active composer', () => {
		expect(
			consultantMailCounsellingTour.steps.find(
				({ id }) => id === 'composer'
			)
		).toMatchObject({ target: '', placement: 'center' });
	});

	it('routes through the real consultant session views', () => {
		const routes = consultantMailCounsellingTour.steps.map((s) => s.route);
		expect(routes).toEqual([
			undefined,
			'/sessions/consultant/sessionPreview',
			'/sessions/consultant/sessionPreview',
			'/sessions/consultant/sessionView',
			undefined,
			'/sessions/consultant/sessionView?sessionListTab=archive'
		]);
	});

	it('uses semantic targets for the list and archive explanations', () => {
		expect(
			consultantMailCounsellingTour.steps
				.filter(({ target }) => target)
				.map(({ target }) => target)
		).toEqual([
			'consultant-enquiries-list',
			'consultant-enquiries-list',
			'consultant-sessions-list',
			'sessions-archive-tab'
		]);
	});
});

describe('frontendTours registry', () => {
	it('lists the introduction first, then the topic tours, with unique ids', () => {
		const ids = frontendTours.map((t) => t.id);
		expect(ids).toEqual([
			'consultant-walkthrough',
			'consultant-case-handover',
			'consultant-calendar',
			'consultant-group-circle',
			'consultant-profile',
			'consultant-live-chat',
			'consultant-timeline',
			'consultant-video-call',
			'consultant-mail-counselling',
			'asker-first-steps',
			'asker-settings'
		]);
		expect(new Set(ids).size).toBe(ids.length);
	});

	it('resolves every i18n key of every tour in every bundled locale (incl. fallback)', () => {
		frontendTours.forEach((tour) => {
			const keys = [
				tour.titleKey,
				tour.summaryKey,
				...tour.steps.flatMap((s) => [s.titleKey, s.contentKey])
			];
			bundledLocales.forEach(([locale, bundle]) => {
				keys.forEach((key) => {
					expect(
						resolvesWithFallback(bundle, key),
						`key ${key} unresolvable for ${locale}`
					).toBe(true);
				});
			});
		});
	});

	it('ships the mail-counselling copy natively in every full locale', () => {
		// de@informal is a sparse overlay by contract (#1101): it carries only
		// values that differ from `de` and falls back for the rest.
		const keys = [
			consultantMailCounsellingTour.titleKey,
			consultantMailCounsellingTour.summaryKey,
			...consultantMailCounsellingTour.steps.flatMap((s) => [
				s.titleKey,
				s.contentKey
			])
		];
		bundledLocales
			.filter(([locale]) => locale !== 'de@informal')
			.forEach(([locale, bundle]) => {
				keys.forEach((key) => {
					expect(
						typeof resolveKey(bundle, key),
						`missing ${locale} key ${key}`
					).toBe('string');
				});
			});
	});

	it('keeps the informal overlay sparse: only du-form step copy, no values identical to de', () => {
		const informalTour = resolveKey(
			deInformalTranslations,
			'tour.mailCounselling'
		) as Record<string, any>;
		const walk = (node: any, base: any, path: string) => {
			Object.entries(node).forEach(([k, v]) => {
				if (v && typeof v === 'object') {
					walk(v, base?.[k], `${path}.${k}`);
				} else {
					expect(v, `${path}.${k} duplicates de`).not.toBe(base?.[k]);
				}
			});
		};
		walk(
			informalTour,
			resolveKey(deTranslations, 'tour.mailCounselling'),
			'tour.mailCounselling'
		);
		// Every step's content is present in du-form.
		consultantMailCounsellingTour.steps.forEach((s) => {
			expect(
				typeof resolveKey(deInformalTranslations, s.contentKey),
				`missing informal ${s.contentKey}`
			).toBe('string');
		});
	});
});
