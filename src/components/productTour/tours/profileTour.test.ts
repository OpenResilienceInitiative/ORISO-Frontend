import { readFileSync } from 'fs';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';
import { describe, expect, it } from 'vite-plus/test';
import { consultantProfileTour } from './profileTour';
import { itKeepsTheTourContract } from './tourDefinitionContract.testkit';

const settingsRoutes = readFileSync(
	resolve(
		dirname(fileURLToPath(import.meta.url)),
		'../../profile/profileSettings.routes.ts'
	),
	'utf8'
);

describe('consultant-profile', () => {
	// Version 2: the tour went from cards to single controls (P0 Übungen).
	itKeepsTheTourContract(consultantProfileTour, 'consultant', 2);

	const steps = consultantProfileTour.steps;

	it('walks the profile tabs in order, control by control', () => {
		expect(steps.map((step) => [step.route, step.target])).toEqual([
			['/profile/allgemeines', 'profile-overview'],
			['/profile/allgemeines/oeffentlich', 'profile-public'],
			['/profile/aktivitaeten/abwesenheit', 'profile-absence'],
			[
				'/profile/aktivitaeten/abwesenheit',
				'livechat-availability-settings'
			],
			['/profile/einstellungen/email', 'profile-notifications'],
			['/profile/einstellungen/email', 'settings-email-main'],
			['/profile/einstellungen/email', 'settings-notify-areas'],
			['/profile/einstellungen/email', 'settings-dnd'],
			['/profile/einstellungen/email', 'settings-browser'],
			['/profile/einstellungen/email', 'settings-mute'],
			['/profile/einstellungen/email', 'settings-system-tone'],
			['/profile/einstellungen/sicherheit', 'profile-security'],
			['/profile/einstellungen/sicherheit', 'settings-recovery'],
			['/profile/einstellungen/anzeige', 'profile-display'],
			['/profile/einstellungen/anzeige', 'settings-timeline'],
			['/profile/einstellungen/anzeige', 'settings-language'],
			['/profile/einstellungen/tastatur', 'profile-shortcuts'],
			['/profile/einstellungen/tastatur', 'settings-send-key'],
			['/profile/hilfe/rundgaenge', 'help-tour-switch']
		]);
	});

	it('keeps only always-present cards mandatory', () => {
		expect(
			steps.filter((step) => !step.optional).map((step) => step.id)
		).toEqual(['overview', 'security', 'help-tours']);
	});

	it('places setting steps automatically (they can sit below the fold)', () => {
		steps
			.filter((step) => step.id !== 'overview')
			.forEach((step) => expect(step.placement).toBe('auto'));
	});

	it('lets the counsellor try what only affects them, and only explains the absence', () => {
		expect(
			steps.filter((step) => step.interactive).map((step) => step.id)
		).toEqual([
			'email',
			'areas',
			'dnd',
			'browser',
			'tone',
			'timeline',
			'send-key'
		]);
		expect(
			steps.find((step) => step.id === 'absence')?.interactive
		).toBeFalsy();
		// Real settings: never a step that waits for a change.
		expect(steps.some((step) => step.advanceOn)).toBe(false);
	});

	it('tags every alternative notification card with the same anchor', () => {
		expect(
			settingsRoutes.match(/tourTarget: 'profile-notifications'/g)
		).toHaveLength(4);
	});

	it('leaves account deletion out', () => {
		expect(
			steps.some((step) => /delet|loesch/i.test(step.target + step.id))
		).toBe(false);
	});
});
