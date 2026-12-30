// @vitest-environment node

/**
 * Guard for the soft fade-in (Frontend#2926): content that arrives after a
 * load in the appointments area fades in with one shared mixin, and never
 * moves for people who asked the system to reduce motion.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

const read = (path: string) =>
	readFileSync(resolve(process.cwd(), path), 'utf8');

const mixinPath = 'src/resources/styles/_fadeIn.scss';

describe('soft fade-in contract', () => {
	it('is one shared mixin, loaded with the global settings', () => {
		expect(existsSync(resolve(process.cwd(), mixinPath))).toBe(true);
		const mixin = read(mixinPath);
		expect(mixin).toMatch(/@mixin soft-fade-in\(/);
		expect(mixin).toMatch(/^\$motion-fade-in-duration: \d+ms;/m);
		expect(mixin).toMatch(/^\$motion-fade-in-easing: /m);
		// Not `both`/`forwards`: a filling animation keeps every row a
		// stacking context, so the next row covered the list's "+" insert
		// button (FE#3044 review). `backwards` leaves nothing behind.
		expect(mixin).toMatch(/animation-fill-mode: backwards;/);
		expect(mixin).not.toMatch(/animation-fill-mode: (both|forwards);/);
		expect(read('src/resources/styles/settings.scss')).toMatch(
			/^@import '\.\/fadeIn';$/m
		);
	});

	it('stands still under prefers-reduced-motion', () => {
		expect(read(mixinPath)).toMatch(
			/@media \(prefers-reduced-motion: reduce\) \{\s*animation: none;/
		);
	});

	it('fades in the calendar entries and the links list', () => {
		const calendar = read('src/components/calendar/calendar.styles.scss');
		const links = read(
			'src/components/directLinks/myDirectLinksPage.styles.scss'
		);
		expect(calendar).toMatch(
			/\.calEntry__inner \{[^}]*@include soft-fade-in/
		);
		expect(calendar).toMatch(
			/\.calendarColumn__day \{[^}]*@include soft-fade-in/
		);
		expect(calendar).toMatch(
			/\.calendarPage__status--overlay \{[^}]*@include soft-fade-in/
		);
		expect(links).toMatch(/&__list \{[^}]*@include soft-fade-in/);
		expect(
			read('src/components/directLinks/MyDirectLinksView.tsx')
		).toMatch(/className="myDirectLinksPage__list"/);
		// Only the mixin writes the motion; no second hand-made fade.
		expect(calendar).not.toMatch(/@keyframes [\w-]*fade/i);
		expect(links).not.toMatch(/@keyframes/);
	});
});
