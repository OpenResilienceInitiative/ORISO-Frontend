// @vitest-environment oriso-jsdom

import * as React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { AvatarPicker } from './AvatarPicker';
import { renderAvatarSvg } from '../../../utils/pseudonymGenerator';
import { COUNSELLOR_AVATAR_FILL } from '../../../utils/avatarColours';

vi.mock('../../../utils/pseudonymGenerator', async (importOriginal) => ({
	...(await importOriginal<
		typeof import('../../../utils/pseudonymGenerator')
	>()),
	renderAvatarSvg: vi.fn(() => Promise.resolve('<svg></svg>'))
}));

const FILES = ['fox.svg', 'magpie.svg', 'owl.svg'];
const defaultTile = {
	avatar: { file: 'yak.svg', bg: '#fff', iconColor: '#000' },
	label: 'Standard'
};

const renderPicker = (value: string | null, onChange = vi.fn()) => {
	render(
		<AvatarPicker
			role="asker"
			layout="row"
			files={FILES}
			value={value}
			onChange={onChange}
			label="Ihr Bild"
			defaultTile={defaultTile}
		/>
	);
	return onChange;
};

const tabStops = () =>
	screen.getAllByRole('radio').filter((tile) => tile.tabIndex === 0);

afterEach(cleanup);

describe('AvatarPicker keyboard (#878 phase 4)', () => {
	it('is one tab stop: the picked tile, else the default tile', () => {
		renderPicker('magpie.svg');
		expect(
			tabStops().map((tile) => tile.getAttribute('aria-label'))
		).toEqual(['magpie']);
		cleanup();

		renderPicker(null);
		expect(
			tabStops().map((tile) => tile.getAttribute('aria-label'))
		).toEqual(['Standard']);
	});

	it('moves focus with the arrows without picking, and picks with Enter', () => {
		const onChange = renderPicker(null);
		const group = screen.getByRole('radiogroup', { name: 'Ihr Bild' });
		screen.getByRole('radio', { name: 'Standard' }).focus();

		fireEvent.keyDown(group, { key: 'ArrowRight' });
		expect(document.activeElement?.getAttribute('aria-label')).toBe('fox');
		fireEvent.keyDown(group, { key: 'End' });
		expect(document.activeElement?.getAttribute('aria-label')).toBe('owl');
		fireEvent.keyDown(group, { key: 'ArrowRight' });
		expect(document.activeElement?.getAttribute('aria-label')).toBe('owl');
		expect(onChange).not.toHaveBeenCalled();

		fireEvent.click(document.activeElement as HTMLElement);
		expect(onChange).toHaveBeenCalledWith('owl.svg');
	});

	it('moves Up and Down one visual row in the grid', () => {
		const styleOf = window.getComputedStyle;
		const spy = vi
			.spyOn(window, 'getComputedStyle')
			.mockImplementation((element, pseudo) => {
				const style = styleOf(element, pseudo);
				return (element as HTMLElement).getAttribute('role') ===
					'radiogroup'
					? new Proxy(style, {
							get: (target, key) =>
								key === 'gridTemplateColumns'
									? '60px 60px'
									: Reflect.get(target, key, target)
						})
					: style;
			});
		render(
			<AvatarPicker
				role="asker"
				layout="grid"
				files={FILES}
				value={null}
				onChange={vi.fn()}
				label="Ihr Bild"
				defaultTile={defaultTile}
			/>
		);
		const group = screen.getByRole('radiogroup', { name: 'Ihr Bild' });
		screen.getByRole('radio', { name: 'Standard' }).focus();

		fireEvent.keyDown(group, { key: 'ArrowDown' });
		expect(document.activeElement?.getAttribute('aria-label')).toBe(
			'magpie'
		);
		fireEvent.keyDown(group, { key: 'ArrowDown' });
		expect(document.activeElement?.getAttribute('aria-label')).toBe('owl');
		fireEvent.keyDown(group, { key: 'ArrowUp' });
		expect(document.activeElement?.getAttribute('aria-label')).toBe('fox');
		spy.mockRestore();
	});

	it('keeps focus on a busy tile and ignores picks while saving', () => {
		const onChange = vi.fn();
		render(
			<AvatarPicker
				role="asker"
				files={FILES}
				value="fox.svg"
				onChange={onChange}
				label="Ihr Bild"
				disabled
			/>
		);
		const fox = screen.getByRole('radio', { name: 'fox' });
		fox.focus();
		fireEvent.click(screen.getByRole('radio', { name: 'owl' }));

		expect(document.activeElement).toBe(fox);
		expect(onChange).not.toHaveBeenCalled();
	});
});

describe('AvatarPicker colours (Frank, 2026-12-01)', () => {
	it('previews counsellor motifs on the raw brand pair, never a per-mode token', () => {
		vi.mocked(renderAvatarSvg).mockClear();
		render(
			<AvatarPicker
				role="consultant"
				files={FILES}
				value={null}
				onChange={vi.fn()}
				label="Ihr Bild"
			/>
		);
		const painted = vi.mocked(renderAvatarSvg).mock.calls.map(([a]) => a);
		expect(painted).toHaveLength(FILES.length);
		for (const avatar of painted) {
			expect(avatar.bg).toBe(COUNSELLOR_AVATAR_FILL);
			// SVG fill attributes cannot hold var(); the tile's colour is the ink.
			expect(avatar.iconColor).toBe('currentColor');
		}
	});
});
