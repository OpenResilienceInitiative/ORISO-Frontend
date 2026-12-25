// @vitest-environment oriso-jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vite-plus/test';
import type { DirectLink } from '../conversationCreate/directLink/directLink';
import type { CalendarEntry } from './calendarModel';

const pending: ((links: DirectLink[]) => void)[] = [];
vi.mock('../../api/apiDirectLinks', () => ({
	DIRECT_LINKS_CHANGED_EVENT: 'direct-links-changed-test',
	apiGetOwnDirectLinks: () =>
		new Promise<DirectLink[]>((resolve) => pending.push(resolve))
}));

const { useAppointmentInvitations } = await import(
	'./useAppointmentInvitations'
);

const entry = {
	id: 'apt-1',
	type: 'appointment',
	kind: 'video',
	start: '2026-12-03T10:00:00',
	end: '2026-12-03T11:00:00',
	ownerId: 'me',
	title: 'x',
	sessionId: 42
} as CalendarEntry;
const linkTo = (url: string) =>
	({ id: url, url, topic: '', sessionId: 42, active: true }) as DirectLink;

/* Review on #2624: an older reply arriving late must not win. */
describe('useAppointmentInvitations', () => {
	it('keeps the newest load when an older reply lands later', async () => {
		const { result } = renderHook(() => useAppointmentInvitations(true));
		act(() => {
			window.dispatchEvent(new Event('direct-links-changed-test'));
		});
		expect(pending).toHaveLength(2);
		await act(async () => pending[1]([linkTo('https://a/new')]));
		await act(async () => pending[0]([linkTo('https://a/old')]));
		expect(result.current(entry)?.url).toBe('https://a/new');
	});
});
