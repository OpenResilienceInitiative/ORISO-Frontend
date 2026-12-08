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
 * Staging demo, Dec 2026: a finished live chat is in the counsellor's
 * archive by itself, and the card says by when it is deleted.
 */
describe('a finished live chat in the archive', () => {
	it('is deleted at the latest 48 hours after it ended', () => {
		const endedAt = Date.UTC(2026, 11, 3, 10, 0) / 1000;
		expect(deletionDeadlineOf(endedAt)).toBe(Date.UTC(2026, 11, 5, 10, 0));
		expect(deletionDeadlineOf(undefined)).toBeNull();
		expect(deletionDeadlineOf(0)).toBeNull();
	});

	it('says on the card by when it is deleted', () => {
		const endedAt = Date.UTC(2026, 11, 3, 10, 0) / 1000;
		const { container } = render(
			<LiveChatDeletionNote endedAtSeconds={endedAt} />
		);
		expect(container.textContent).toContain('liveChat.archive.deletedBy:');
	});

	it('says nothing without an end time', () => {
		const { container } = render(
			<LiveChatDeletionNote endedAtSeconds={undefined} />
		);
		expect(container.textContent).toBe('');
	});
});
