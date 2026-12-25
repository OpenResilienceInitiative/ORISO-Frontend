// @vitest-environment oriso-jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';
import { DEFAULT_PRIMARY_SEED } from './theme/orisoTuning';
import {
	COUNSELLOR_AVATAR_VARS,
	DEFAULT_COUNSELLOR_AVATAR_COLOURS,
	counsellorAvatarColoursFrom,
	counsellorAvatarColoursOf,
	counsellorAvatarTokens
} from './avatarColours';

describe('counsellor avatar colours (Frank, 2026-12-01)', () => {
	it('takes the configured primary raw and picks the ink once from it', () => {
		expect(counsellorAvatarColoursOf('#0057B8')).toEqual({
			bg: '#0057b8',
			ink: '#ffffff'
		});
		// A light brand gets dark ink, still decided from the raw colour alone.
		expect(counsellorAvatarColoursOf('#ffd400').ink).toBe('#1a1a1a');
	});

	it('falls back to the compiled default without a usable primary', () => {
		expect(counsellorAvatarColoursOf(undefined)).toEqual(
			DEFAULT_COUNSELLOR_AVATAR_COLOURS
		);
		expect(counsellorAvatarColoursOf('red')).toEqual(
			DEFAULT_COUNSELLOR_AVATAR_COLOURS
		);
	});

	it('writes the pair as two custom properties', () => {
		expect(counsellorAvatarTokens('#0057b8')).toEqual({
			[COUNSELLOR_AVATAR_VARS.bg]: '#0057b8',
			[COUNSELLOR_AVATAR_VARS.ink]: '#ffffff'
		});
	});

	it('reads the pair back as hex for the call, else the default', () => {
		const root = document.createElement('div');
		document.body.appendChild(root);
		expect(counsellorAvatarColoursFrom(root)).toEqual(
			DEFAULT_COUNSELLOR_AVATAR_COLOURS
		);
		root.style.setProperty(COUNSELLOR_AVATAR_VARS.bg, '#0057b8');
		root.style.setProperty(COUNSELLOR_AVATAR_VARS.ink, '#ffffff');
		expect(counsellorAvatarColoursFrom(root)).toEqual({
			bg: '#0057b8',
			ink: '#ffffff'
		});
		expect(counsellorAvatarColoursFrom(null)).toEqual(
			DEFAULT_COUNSELLOR_AVATAR_COLOURS
		);
		root.remove();
	});
});

describe('default counsellor avatar colour (Frank, 1 Dec: from the token, never hardcoded)', () => {
	it('is the shipped default primary token, the one the whole palette derives from', () => {
		const shipped = readFileSync(
			resolve(
				process.cwd(),
				'src/resources/styles/mui-variables-mapping.scss'
			),
			'utf8'
		).match(/--m3-primary:\s*(#[0-9a-fA-F]{6})/)?.[1];
		expect(shipped?.toLowerCase()).toBe(DEFAULT_PRIMARY_SEED);
	});

	it('takes fill and ink from that seed, like any configured primary', () => {
		expect(DEFAULT_COUNSELLOR_AVATAR_COLOURS).toEqual(
			counsellorAvatarColoursOf(DEFAULT_PRIMARY_SEED)
		);
		expect(counsellorAvatarColoursOf(undefined)).toEqual(
			counsellorAvatarColoursOf(DEFAULT_PRIMARY_SEED)
		);
	});
});
