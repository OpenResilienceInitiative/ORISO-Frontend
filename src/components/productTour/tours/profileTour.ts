import type { TourDefinition, TourStep } from '../types';

const NOTIFICATIONS = '/profile/einstellungen/email';

/** A step on one control of a settings page; `auto` as it can sit below the fold. */
const setting = (
	id: string,
	key: string,
	route: string,
	target: string,
	extra: Partial<TourStep> = {}
): TourStep => ({
	id,
	route,
	target,
	placement: 'auto',
	titleKey: `tour.profile.step.${key}.title`,
	contentKey: `tour.profile.step.${key}.intro`,
	...extra
});

/**
 * FE#2341 / TOUR-11 (FE#1036), deepened for P0 Übungen (Frank,
 * 2026-12-01: "Konfiguration … muss gut erklärt sein"): the counsellor
 * profile, control by control. These are the counsellor's real settings,
 * so nothing is practised in memory: steps that invite a change are
 * `interactive` and keep Next (a setting is a choice, not a task); steps on
 * something with an effect on advice seekers (absence) only explain.
 *
 * Old and new notifications are alternatives: the card step shows in both,
 * the control steps of the new panel are optional and drop out where it is
 * off. Account deletion is left out.
 */
export const consultantProfileTour: TourDefinition = {
	id: 'consultant-profile',
	version: 2,
	surface: 'frontend',
	audiences: ['consultant'],
	titleKey: 'tour.profile.title',
	summaryKey: 'tour.profile.summary',
	steps: [
		{
			id: 'overview',
			route: '/profile/allgemeines',
			target: 'profile-overview',
			placement: 'center',
			titleKey: 'tour.profile.step.overview.title',
			contentKey: 'tour.profile.step.overview.intro'
		},
		setting(
			'public',
			'public',
			'/profile/allgemeines/oeffentlich',
			'profile-public',
			{ optional: true }
		),
		setting(
			'absence',
			'absence',
			'/profile/aktivitaeten/abwesenheit',
			'profile-absence',
			{ optional: true }
		),
		// Explained only: "Bin verfügbar" shows the counsellor to waiting
		// advice seekers, so it is switched on for real work, not in a tour.
		setting(
			'livechat',
			'liveChat',
			'/profile/aktivitaeten/abwesenheit',
			'livechat-availability-settings',
			{ optional: true }
		),
		setting(
			'notifications',
			'notifications',
			NOTIFICATIONS,
			'profile-notifications',
			{ optional: true }
		),
		setting('email', 'email', NOTIFICATIONS, 'settings-email-main', {
			optional: true,
			interactive: true
		}),
		setting('areas', 'areas', NOTIFICATIONS, 'settings-notify-areas', {
			optional: true,
			interactive: true
		}),
		setting('dnd', 'dnd', NOTIFICATIONS, 'settings-dnd', {
			optional: true,
			interactive: true
		}),
		setting('browser', 'browser', NOTIFICATIONS, 'settings-browser', {
			optional: true,
			interactive: true
		}),
		setting('mute', 'mute', NOTIFICATIONS, 'settings-mute', {
			optional: true
		}),
		setting('tone', 'tone', NOTIFICATIONS, 'settings-system-tone', {
			optional: true,
			interactive: true
		}),
		setting(
			'security',
			'security',
			'/profile/einstellungen/sicherheit',
			'profile-security'
		),
		setting(
			'recovery',
			'recovery',
			'/profile/einstellungen/sicherheit',
			'settings-recovery',
			{ optional: true }
		),
		setting(
			'display',
			'display',
			'/profile/einstellungen/anzeige',
			'profile-display',
			{ optional: true }
		),
		setting(
			'timeline',
			'timeline',
			'/profile/einstellungen/anzeige',
			'settings-timeline',
			{ optional: true, interactive: true }
		),
		setting(
			'language',
			'language',
			'/profile/einstellungen/anzeige',
			'settings-language',
			{ optional: true }
		),
		setting(
			'shortcuts',
			'shortcuts',
			'/profile/einstellungen/tastatur',
			'profile-shortcuts',
			{ optional: true }
		),
		setting(
			'send-key',
			'sendKey',
			'/profile/einstellungen/tastatur',
			'settings-send-key',
			{ optional: true, interactive: true }
		),
		setting(
			'help-tours',
			'helpTours',
			'/profile/hilfe/rundgaenge',
			'help-tour-switch'
		)
	]
};
