// @vitest-environment oriso-jsdom

import * as React from 'react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import type { InviteLinkContext } from '../../api/apiGetInviteLinkContext';

/* The room owns the entry screen; here only what "Beitreten" does matters. */
const roomProps = vi.hoisted(() => ({ current: null as any }));
vi.mock('../waitingRoom/callEntry/CallEntryRoom', () => ({
	CallEntryRoom: (props: any) => {
		roomProps.current = props;
		return <div data-testid="call-entry-room" />;
	}
}));
vi.mock('../waitingRoom/callEntry/useLiveCallDevices', () => ({
	useLiveCallDevices: () => ({
		devices: [],
		stream: null,
		micLevel: 0,
		blocker: null,
		cameraMissing: false,
		retry: vi.fn()
	})
}));

const i18nMock = vi.hoisted(() => {
	const catalogue: Record<string, string> = {
		'directLink.entry.inactive': 'Dieser Link ist nicht mehr aktiv.',
		'directLink.entry.joinFailed':
			'Das hat nicht geklappt. Bitte versuchen Sie es erneut.'
	};
	return { t: (key: string) => catalogue[key] ?? key };
});
vi.mock('react-i18next', () => ({ useTranslation: () => i18nMock }));

const { DirectLinkCallEntry } = await import('./DirectLinkCallEntry');

const context = {
	tenantId: 1,
	agencyId: 7,
	topicId: 11,
	chatType: 'VIDEO'
} as unknown as InviteLinkContext;

const account = { username: 'u', password: 'p', identity: {} } as never;

const join = async (register: () => Promise<void>) => {
	render(
		<DirectLinkCallEntry
			token="tok"
			context={context}
			modality="video"
			deps={{ register, open: vi.fn() }}
		/>
	);
	await waitFor(() => expect(roomProps.current).not.toBeNull());
	await act(async () => {
		await roomProps.current.onJoin(account);
	});
	return screen.findByRole('alert');
};

describe('DirectLinkCallEntry join failure', () => {
	afterEach(cleanup);
	it('says a switched-off link is no longer active (#2012)', async () => {
		const alert = await join(() =>
			Promise.reject(new Response('', { status: 410 }))
		);
		expect(alert.textContent).toContain(
			'Dieser Link ist nicht mehr aktiv.'
		);
		expect(alert.textContent).toContain(
			'registration.callEntry.blocker.linkInvalid.body'
		);
	});

	it('keeps the retry text for any other failure', async () => {
		const alert = await join(() =>
			Promise.reject(new Response('', { status: 500 }))
		);
		expect(alert.textContent).toContain(
			'Das hat nicht geklappt. Bitte versuchen Sie es erneut.'
		);
	});
});
