// @vitest-environment oriso-jsdom
import { describe, expect, it } from 'vite-plus/test';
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
