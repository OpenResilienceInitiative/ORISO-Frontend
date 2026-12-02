// @vitest-environment oriso-jsdom
/**
 * W5 (Dev flow test, 1 Dec 2026): the password rule chips sat in one
 * horizontally scrolling row, so "1 lowercase letter" and the special
 * character rule were cut off ("1 lo…") and only readable after a sideways
 * scroll. The rules wrap onto a second line instead; every rule is readable
 * without scrolling.
 */
import * as React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { PasswordRuleChips } from './PasswordRuleChips';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));

describe('PasswordRuleChips (W5)', () => {
	afterEach(cleanup);

	it('wraps the rules instead of scrolling them sideways', () => {
		render(<PasswordRuleChips password="" />);
		const list = screen.getByRole('list');
		const style = window.getComputedStyle(list);
		expect(style.flexWrap).toBe('wrap');
		expect(style.overflowX).not.toBe('auto');
		expect(style.overflowX).not.toBe('scroll');
	});

	it('is not a focus stop of its own once nothing scrolls', () => {
		render(<PasswordRuleChips password="" />);
		expect(screen.getByRole('list').hasAttribute('tabindex')).toBe(false);
	});

	it('still names all five rules', () => {
		render(<PasswordRuleChips password="" />);
		expect(screen.getAllByRole('listitem')).toHaveLength(5);
	});
});
