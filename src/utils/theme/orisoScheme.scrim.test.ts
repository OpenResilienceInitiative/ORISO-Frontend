import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	computeOrisoPalette,
	type ContrastLevel,
	type OrisoSchemeName
} from './orisoScheme';

// Overlay scrim (Frank, 2026-12-01): the milky white veil behind menus and
// dialogs suits light mode but glares in dark mode. One scrim role per mode,
// and every overlay takes it, so no component mixes its own veil.

const SEED = { primary: '#a5000a' };
const schemes: OrisoSchemeName[] = ['light', 'dark', 'inverted'];
const contrasts: ContrastLevel[] = ['standard', 'medium', 'high'];

/** `#rrggbbaa` → [r, g, b, alpha 0–1]. */
const rgba = (value: string): [number, number, number, number] => {
	expect(value).toMatch(/^#[0-9a-f]{8}$/);
	const [r, g, b, a] = [1, 3, 5, 7].map((i) =>
		parseInt(value.slice(i, i + 2), 16)
	);
	return [r, g, b, a / 255];
};

const scrimOf = (scheme: OrisoSchemeName, contrast: ContrastLevel) => {
	const { tokens } = computeOrisoPalette(SEED, scheme, contrast);
	return {
		fill: rgba(tokens['--oriso-scrim']),
		blur: tokens['--oriso-scrim-blur']
	};
};

describe('overlay scrim role', () => {
	it('inverted ignores the contrast level, like every other role', () => {
		const levels = contrasts.map((c) => scrimOf('inverted', c));
		expect(levels[1]).toEqual(levels[0]);
		expect(levels[2]).toEqual(levels[0]);
	});

	it.each(schemes.flatMap((s) => contrasts.map((c) => [s, c] as const)))(
		'%s / %s defines a translucent scrim and a blur length',
		(scheme, contrast) => {
			const { fill, blur } = scrimOf(scheme, contrast);
			expect(fill[3]).toBeGreaterThan(0.5);
			expect(fill[3]).toBeLessThan(1);
			expect(blur).toMatch(/^\d+px$/);
		}
	);

	it('keeps the light veil white and soft, as today', () => {
		const { fill, blur } = scrimOf('light', 'standard');
		expect(fill.slice(0, 3)).toEqual([255, 255, 255]);
		expect(fill[3]).toBeCloseTo(0.8, 2);
		expect(blur).toBe('2px');
	});

	it.each(['dark', 'inverted'] as const)(
		'%s takes a dark scrim without blur (M3)',
		(scheme) => {
			const { fill, blur } = scrimOf(scheme, 'standard');
			expect(fill.slice(0, 3)).toEqual([0, 0, 0]);
			expect(blur).toBe('0px');
		}
	);

	it.each(['light', 'dark'] as const)(
		'%s covers more and drops the blur as contrast rises',
		(scheme) => {
			const [standard, medium, high] = contrasts.map((c) =>
				scrimOf(scheme, c)
			);
			expect(medium.fill[3]).toBeGreaterThan(standard.fill[3]);
			expect(high.fill[3]).toBeGreaterThan(medium.fill[3]);
			expect(medium.blur).toBe('0px');
			expect(high.blur).toBe('0px');
		}
	);
});

// Every full-screen veil reads the role instead of a colour of its own.
const root = path.resolve(__dirname, '../../..');
const overlays: Array<[file: string, selector: string]> = [
	['src/features/menu-effects/menuEffects.scss', '.orisoMenuBackdrop {'],
	['src/components/overlay/overlay.styles.scss', '&__background {'],
	['src/components/m3Dialog/m3Dialog.styles.scss', '.m3Dialog__backdrop {'],
	['src/components/pseudonym/LeaveQueueDialog.styles.scss', 'background:'],
	[
		'src/components/twoFactorAuth/twoFactorSetupDialog.styles.scss',
		'&__backdrop {'
	],
	['src/components/call/FloatingCallWidget.scss', '.call-modal-backdrop {'],
	['src/components/call/GroupCallWidget.scss', '.call-modal-backdrop {'],
	[
		'src/features/keyboard-shortcuts/components/CommandPaletteDialog.styles.scss',
		'&::backdrop {'
	],
	[
		'src/features/keyboard-shortcuts/components/ShortcutHelpDialog.styles.scss',
		'&::backdrop {'
	],
	['src/components/app/mobileNavigation.scss', '.m3Dialog__backdrop {']
];

/** The declarations from `selector` to its closing brace. */
const blockAfter = (source: string, selector: string): string => {
	const start = source.indexOf(selector);
	expect(start, `${selector} not found`).toBeGreaterThanOrEqual(0);
	const end = source.indexOf('}', start);
	return source.slice(start, end);
};

describe('overlays use the scrim role', () => {
	it.each(overlays)('%s %s', (file, selector) => {
		const block = blockAfter(
			readFileSync(path.join(root, file), 'utf8'),
			selector
		);
		expect(block).toContain('var(--oriso-scrim)');
		expect(block).not.toMatch(/rgba?\(|#[0-9a-f]{3,8}\b/i);
	});

	it('no stylesheet gives the M3 dialog backdrop a colour of its own', () => {
		// The sign-in page keeps its own stage and is owned elsewhere.
		const allowed = new Set([
			'src/components/login/login.styles.scss',
			'src/components/m3Dialog/m3Dialog.styles.scss',
			'src/components/app/mobileNavigation.scss'
		]);
		const listed = execFileSync(
			'git',
			['grep', '-l', 'm3Dialog__backdrop', '--', '*.scss'],
			{ cwd: root, encoding: 'utf8' }
		)
			.split('\n')
			.filter(Boolean);
		expect(listed.filter((file) => !allowed.has(file))).toEqual([]);
	});

	it('OrisoDialog styles its backdrop with the scrim role', () => {
		const source = readFileSync(
			path.join(root, 'src/components/modal/OrisoDialog.tsx'),
			'utf8'
		);
		const backdrop = blockAfter(source, 'BackdropProps={{');
		expect(backdrop).not.toMatch(/rgba?\(/);
		expect(backdrop).toContain('var(--oriso-scrim)');
	});
});
