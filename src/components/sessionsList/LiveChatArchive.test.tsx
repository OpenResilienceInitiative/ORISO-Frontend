// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

const navigate = vi.hoisted(() => vi.fn());
vi.mock('react-router-dom', () => ({ useNavigate: () => navigate }));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, options?: Record<string, unknown>) =>
			options ? `${key}:${JSON.stringify(options)}` : key,
		i18n: { language: 'de' }
	})
}));

const { LiveChatArchive, deletionDeadlineOf } = await import(
	'./LiveChatArchive'
);

/*
 * Product owner, 3 Dec 2026: a finished live chat leaves the counsellor's
 * conversations but is not simply gone. It lies in the live-chat archive,
 * readable, until the server deletes it.
 */
const finished = (id: number, name: string, endedAtSeconds: number) =>
	({
		session: {
			id,
			status: 3,
			messageDate: endedAtSeconds,
			matrixRoomId: `!room${id}:oriso.org`,
			conversationType: 'LIVE_CHAT'
		},
		user: { username: name }
	}) as any;

afterEach(() => {
	cleanup();
	navigate.mockReset();
});

describe('the live-chat archive', () => {
	it('is not there without finished live chats', () => {
		const { container } = render(
			<LiveChatArchive
				sessions={[]}
				listPath="/sessions/consultant/sessionView"
			/>
		);
		expect(container.textContent).toBe('');
	});

	it('is folded, saying how many it holds', () => {
		render(
			<LiveChatArchive
				sessions={[
					finished(1, 'fuchs', 1_000),
					finished(2, 'igel', 2_000)
				]}
				listPath="/sessions/consultant/sessionView"
			/>
		);
		const toggle = screen.getByRole('button', {
			name: 'liveChat.archive.title:{"count":2}'
		});
		expect(toggle.getAttribute('aria-expanded')).toBe('false');
		expect(screen.queryByText('fuchs')).toBeNull();
	});

	it('opens to the chats, newest first, each with the day it is deleted', () => {
		render(
			<LiveChatArchive
				sessions={[
					finished(1, 'fuchs', 1_000),
					finished(2, 'igel', 2_000)
				]}
				listPath="/sessions/consultant/sessionView"
			/>
		);
		fireEvent.click(screen.getByRole('button', { expanded: false }));
		const names = screen
			.getAllByRole('link')
			.map((link) => link.textContent ?? '');
		expect(names[0]).toContain('igel');
		expect(names[1]).toContain('fuchs');
		expect(names[0]).toContain('liveChat.archive.deletedBy');
	});

	it('opens a chat to read', () => {
		render(
			<LiveChatArchive
				sessions={[finished(2, 'igel', 2_000)]}
				listPath="/sessions/consultant/sessionView"
			/>
		);
		fireEvent.click(screen.getByRole('button', { expanded: false }));
		fireEvent.click(screen.getByRole('link'));
		expect(navigate).toHaveBeenCalledWith(
			`/sessions/consultant/sessionView/${encodeURIComponent('!room2:oriso.org')}/2`
		);
	});
});

describe('when an archived live chat is deleted', () => {
	it('at the latest 48 hours after it ended', () => {
		expect(deletionDeadlineOf(finished(1, 'x', 1_000))).toBe(
			1_000 * 1000 + 48 * 60 * 60 * 1000
		);
	});

	it('unknown without an end time', () => {
		expect(deletionDeadlineOf(finished(1, 'x', 0))).toBeNull();
	});
});
