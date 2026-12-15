// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, options?: { date?: string }) =>
			options?.date ? `${key}:${options.date}` : key,
		i18n: { language: 'de' }
	})
}));

const { LiveChatDeletionNote, deletionDeadlineOf } = await import(
	'./LiveChatDeletionNote'
);

afterEach(() => cleanup());

/*
 * Product decision, Dec 2026: a live chat that ended or that the counsellor
 * archived stays readable in the archive until the server removes it, and the
 * card says by when. The server sends the date; the list's `messageDate` is 0
 * for these rows, so the card could not compute it (Frank found no 48 hours).
 */
describe('a live chat in the archive', () => {
	it('is removed at the time the server sends', () => {
		expect(deletionDeadlineOf('2026-12-06T14:00:00Z')).toBe(
			Date.UTC(2026, 11, 6, 14, 0)
		);
		expect(deletionDeadlineOf(undefined)).toBeNull();
		expect(deletionDeadlineOf(null)).toBeNull();
		expect(deletionDeadlineOf('')).toBeNull();
		expect(deletionDeadlineOf('not a date')).toBeNull();
	});

	it('falls back to 48 hours after an ended chat while the server sends no date', () => {
		const endedAt = Date.UTC(2026, 11, 3, 10, 0) / 1000;
		expect(deletionDeadlineOf(undefined, endedAt)).toBe(
			Date.UTC(2026, 11, 5, 10, 0)
		);
		expect(deletionDeadlineOf('2026-12-06T14:00:00Z', endedAt)).toBe(
			Date.UTC(2026, 11, 6, 14, 0)
		);
		expect(deletionDeadlineOf(undefined, 0)).toBeNull();
	});

	it('says on the card by when it is removed', () => {
		const { container } = render(
			<LiveChatDeletionNote deletionDate="2026-12-06T14:00:00Z" />
		);
		expect(container.textContent).toContain('liveChat.archive.deletedBy:');
	});

	it('says nothing without a date', () => {
		const { container } = render(
			<LiveChatDeletionNote deletionDate={undefined} />
		);
		expect(container.textContent).toBe('');
	});
});
