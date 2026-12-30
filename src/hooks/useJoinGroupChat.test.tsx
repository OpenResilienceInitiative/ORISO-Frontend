// @vitest-environment oriso-jsdom

import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { apiPutGroupChat, GROUP_CHAT_API } from '../api';
import { useJoinGroupChat } from './useJoinGroupChat';
import {
	forgetGroupInviteToken,
	rememberGroupInviteToken
} from '../components/groupChat/groupInviteTokenMemory';

vi.mock('../api', () => ({
	apiPutGroupChat: vi.fn(() => Promise.resolve()),
	GROUP_CHAT_API: { ASSIGN: '/assign', JOIN: '/join' }
}));

const tenant = vi.hoisted(() => ({
	current: { settings: { featureGroupChatV2Enabled: true } } as {
		settings: { featureGroupChatV2Enabled: boolean };
	} | null
}));
vi.mock('../globalState', () => ({
	useTenant: () => tenant.current
}));

describe('useJoinGroupChat', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		tenant.current = { settings: { featureGroupChatV2Enabled: true } };
	});

	it('assigns an invited user before the visible join action and says so', async () => {
		const { result } = renderHook(() => useJoinGroupChat());

		await expect(result.current.joinGroupChat('1013')).resolves.toBe(true);
		expect(apiPutGroupChat).toHaveBeenCalledWith(
			'1013',
			GROUP_CHAT_API.ASSIGN
		);
		expect(result.current.tenantReady).toBe(true);
	});

	it('sends the link token so the server can check the invite (#1237)', async () => {
		const { result } = renderHook(() => useJoinGroupChat());

		await expect(
			result.current.joinGroupChat('1013.Ab3_x-Yz')
		).resolves.toBe(true);
		expect(apiPutGroupChat).toHaveBeenCalledWith(
			'1013',
			GROUP_CHAT_API.ASSIGN,
			{ inviteToken: 'Ab3_x-Yz' }
		);
	});

	/* #1684: the address only names the group after the first load; the
	   token is the one this tab kept. */
	it('sends the token kept for this tab when the id is the number alone', async () => {
		rememberGroupInviteToken('1013', 'Ab3_x-Yz');
		try {
			const { result } = renderHook(() => useJoinGroupChat());

			await expect(result.current.joinGroupChat('1013')).resolves.toBe(
				true
			);
			expect(apiPutGroupChat).toHaveBeenCalledWith(
				'1013',
				GROUP_CHAT_API.ASSIGN,
				{ inviteToken: 'Ab3_x-Yz' }
			);
		} finally {
			forgetGroupInviteToken('1013');
		}
	});

	it('does not call the server with something that is no invite id', async () => {
		const { result } = renderHook(() => useJoinGroupChat());

		await expect(result.current.joinGroupChat('not-a-group')).resolves.toBe(
			false
		);
		expect(apiPutGroupChat).not.toHaveBeenCalled();
	});

	it('does nothing while the tenant is still loading, and reports it', async () => {
		tenant.current = null;
		const { result } = renderHook(() => useJoinGroupChat());

		expect(result.current.tenantReady).toBe(false);
		await expect(result.current.joinGroupChat('1013')).resolves.toBe(false);
		expect(apiPutGroupChat).not.toHaveBeenCalled();
	});

	it('resolves false when the feature is off, so nobody navigates', async () => {
		tenant.current = { settings: { featureGroupChatV2Enabled: false } };
		const { result } = renderHook(() => useJoinGroupChat());

		await expect(result.current.joinGroupChat('1013')).resolves.toBe(false);
		expect(apiPutGroupChat).not.toHaveBeenCalled();
	});
});
