// @vitest-environment oriso-jsdom
import * as React from 'react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RoomMemberEvent } from 'matrix-js-sdk';
import { afterEach, beforeEach, expect, it, vi } from 'vite-plus/test';
import { MemoryRouter } from 'react-router-dom';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { MessageSubmitInterfaceComponent } from './messageSubmitInterfaceComponent';
import {
	buildMockGroupSession,
	ComposerStoryDecorator
} from './__storybook__/composerStoryDecorator';
import { SessionTypeContext } from '../../globalState';
import { MatrixClientContext } from '../../globalState/context/MatrixClientContext';
import { SESSION_LIST_TYPES } from '../session/sessionHelpers';
import { Modality } from '../session/getModality';
import en from '../../resources/i18n/en/common.json';
import { chatTransportService } from '../../services/chatTransportService';
import * as consultants from '../../api/apiGetAgencyConsultantList';

vi.hoisted(() => {
	Object.defineProperty(document, 'elementFromPoint', {
		configurable: true,
		value: () => null
	});
});

vi.mock('../../api/apiPostError', async (original) => ({
	...(await original<typeof import('../../api/apiPostError')>()),
	apiPostError: async () => ({})
}));

vi.mock('../../hooks/useE2EE', () => ({
	useE2EE: () => ({ ready: true, encryptRoom: async () => {} })
}));

const i18n = createInstance().use(initReactI18next);
const ROOM_ID = '!storybook-group:example.org';

/**
 * One Matrix client for the whole test, as in the app. The story decorator
 * builds a fresh stand-in on every render, which re-runs every effect and
 * so hides a missing membership listener.
 */
const liveRoom = ({ lazy = false }: { lazy?: boolean } = {}) => {
	const members = [
		{
			userId: '@alpaka.leon:beratung.local',
			name: 'Alpaka Leon',
			membership: 'join'
		},
		...(lazy
			? []
			: [
					{
						userId: '@bruno.p:beratung.local',
						name: 'Bruno P.',
						membership: 'join'
					}
				])
	];
	// lazyLoadMembers: a silent member is in the room, but not in the cache
	// until the full membership is loaded, which emits nothing here.
	let membersLoaded = !lazy;
	const listeners = new Map<string, Set<(...args: any[]) => void>>();
	const room = {
		roomId: ROOM_ID,
		getMembers: () => members,
		getJoinedMembers: () =>
			members.filter((member) => member.membership === 'join'),
		membersLoaded: () => membersLoaded
	};
	vi.spyOn(chatTransportService, 'getMatrixRoom').mockImplementation(
		() => room as any
	);
	vi.spyOn(chatTransportService, 'loadMatrixRoomMembers').mockImplementation(
		async () => {
			if (!membersLoaded) {
				members.push({
					userId: '@bruno.p:beratung.local',
					name: 'Bruno P.',
					membership: 'join'
				});
				membersLoaded = true;
			}
			return members;
		}
	);
	const emitMembership = (userId: string, membership: string) =>
		listeners
			.get(RoomMemberEvent.Membership)
			?.forEach((fn) =>
				fn({}, { roomId: ROOM_ID, userId, membership }, undefined)
			);
	const client = {
		getRoom: () => room,
		getUserId: () => '@bart:beratung.local',
		on: (name: string, listener: (...args: any[]) => void) => {
			if (!listeners.has(name)) listeners.set(name, new Set());
			listeners.get(name)!.add(listener);
		},
		off: (name: string, listener: (...args: any[]) => void) =>
			listeners.get(name)?.delete(listener)
	};
	const service = {
		getClient: () => client,
		onClientChange: () => () => {}
	};
	return {
		service,
		join: (userId: string, name: string) => {
			members.push({ userId, name, membership: 'join' });
			emitMembership(userId, 'join');
		},
		leave: (userId: string) => {
			const member = members.find((entry) => entry.userId === userId);
			if (member) member.membership = 'leave';
			emitMembership(userId, 'leave');
		}
	};
};

const group = buildMockGroupSession();
const session = {
	...group,
	item: { ...group.item, conversationType: Modality.SELF_HELP },
	consultant: {
		...group.consultant,
		username: 'alex.abwesend',
		displayName: 'Alex Abwesend'
	}
};

beforeEach(async () => {
	localStorage.clear();
	await i18n.init({
		lng: 'en',
		fallbackLng: false,
		resources: { en: { translation: en } }
	});
});
afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	localStorage.clear();
});

const renderComposer = (
	room: ReturnType<typeof liveRoom>,
	{
		activeSession = session,
		targetRoomId
	}: { activeSession?: any; targetRoomId?: string } = {}
) => {
	render(
		<I18nextProvider i18n={i18n}>
			<MemoryRouter>
				<SessionTypeContext.Provider
					value={{
						type: SESSION_LIST_TYPES.MY_SESSION,
						path: '/sessions'
					}}
				>
					<ComposerStoryDecorator activeSession={activeSession}>
						<MatrixClientContext.Provider
							value={{
								matrixClientService: room.service as any,
								setMatrixClientService: () => {}
							}}
						>
							<MessageSubmitInterfaceComponent
								autoFocusEditor={false}
								placeholder="Synthetic message"
								targetRoomId={targetRoomId}
							/>
						</MatrixClientContext.Provider>
					</ComposerStoryDecorator>
				</SessionTypeContext.Provider>
			</MemoryRouter>
		</I18nextProvider>
	);
	const user = userEvent.setup();
	const openMentions = async () => {
		await user.click(
			await screen.findByRole('button', { name: /mention/i })
		);
		return () =>
			(document.querySelector('.mentionList')?.textContent || '').trim();
	};

	return openMentions;
};

it('offers a Gesprächskreis member who joins after the composer opened (#2800)', async () => {
	const room = liveRoom();
	const openMentions = renderComposer(room);
	const user = userEvent.setup();
	let listText = await openMentions();
	await waitFor(() => expect(listText()).toMatch(/Leon/));
	expect(listText()).not.toMatch(/Carla/);
	await user.keyboard('{Escape}');

	act(() => room.join('@carla.c:beratung.local', 'Carla C.'));

	listText = await openMentions();
	await waitFor(() => expect(listText()).toMatch(/Carla|C\. C\./));
	expect(listText()).not.toMatch(/Abwesend/);
});

it('loads the full membership of a Gesprächskreis entered directly, so a silent member is offered (#2800)', async () => {
	const room = liveRoom({ lazy: true });
	const openMentions = renderComposer(room);
	const listText = await openMentions();
	await waitFor(() => expect(listText()).toMatch(/B\. P\./));
	expect(listText()).toMatch(/Leon/);
});

it('drops a member who leaves while the @ list is open (#2800)', async () => {
	const room = liveRoom();
	const openMentions = renderComposer(room);
	const listText = await openMentions();
	await waitFor(() => expect(listText()).toMatch(/B\. P\./));

	act(() => room.leave('@bruno.p:beratung.local'));

	await waitFor(() => expect(listText()).not.toMatch(/B\. P\./));
	expect(listText()).toMatch(/Leon/);
});

// #3166: the supervision side room has its own members; the client chat's
// audience says nothing about who reads along there.
it('lists the supervision room members first and as in the chat', async () => {
	const SIDE_ROOM_ID = '!supervision:example.org';
	const client = liveRoom();
	const sideMembers = [
		{ userId: '@bart:beratung.local', membership: 'join' },
		{ userId: '@sophie.super:beratung.local', membership: 'join' }
	];
	const clientChat = client.service.getClient().getRoom();
	const sideRoom = {
		roomId: SIDE_ROOM_ID,
		getMembers: () => sideMembers,
		getJoinedMembers: () => sideMembers,
		membersLoaded: () => true
	};
	vi.spyOn(chatTransportService, 'getMatrixRoom').mockImplementation(
		(roomId: string) =>
			(roomId === SIDE_ROOM_ID ? sideRoom : clientChat) as any
	);
	client.service.getClient().getRoom = ((roomId: string) =>
		roomId === SIDE_ROOM_ID ? sideRoom : clientChat) as any;
	vi.spyOn(consultants, 'fetchAgencyConsultantList').mockResolvedValue([
		{
			consultantId: 'c-1',
			displayName: 'Anna Absent',
			username: 'anna.absent',
			matrixUserId: '@anna.absent:beratung.local'
		},
		{
			consultantId: 'c-2',
			displayName: 'Sophie Super',
			username: 'sophie.super',
			matrixUserId: '@sophie.super:beratung.local'
		}
	] as any);
	const oneToOne = {
		...session,
		isGroup: false,
		isSession: true,
		item: {
			...session.item,
			agencyId: 1,
			conversationType: Modality.AGENCY_COUNSELLING
		}
	};

	const openMentions = renderComposer(client, {
		activeSession: oneToOne,
		targetRoomId: SIDE_ROOM_ID
	});
	const listText = await openMentions();

	await waitFor(() => expect(listText()).toMatch(/Sophie Super/));
	const rows = Array.from(document.querySelectorAll('.mentionList__row')).map(
		(row) => row.textContent || ''
	);
	expect(rows[0]).toContain('Sophie Super');
	expect(rows[0]).not.toContain(en.message.mention.notInChat);
	expect(rows[1]).toContain(en.message.mention.notInChat);
});

it('calls nobody "not in chat" before the side room members have loaded (#3166)', async () => {
	const SIDE_ROOM_ID = '!supervision:example.org';
	const client = liveRoom();
	const clientChat = client.service.getClient().getRoom();
	let loaded = false;
	let finishLoading: () => void = () => undefined;
	const loading = new Promise<void>((resolve) => {
		finishLoading = resolve;
	});
	const sideMembers = () => [
		{ userId: '@bart:beratung.local', membership: 'join' },
		...(loaded
			? [{ userId: '@sophie.super:beratung.local', membership: 'join' }]
			: [])
	];
	const sideRoom = {
		roomId: SIDE_ROOM_ID,
		getMembers: sideMembers,
		getJoinedMembers: sideMembers,
		membersLoaded: () => loaded
	};
	const roomFor = (roomId: string) =>
		(roomId === SIDE_ROOM_ID ? sideRoom : clientChat) as any;
	vi.spyOn(chatTransportService, 'getMatrixRoom').mockImplementation(roomFor);
	client.service.getClient().getRoom = roomFor;
	vi.spyOn(chatTransportService, 'loadMatrixRoomMembers').mockImplementation(
		async () => {
			await loading;
			loaded = true;
			return sideMembers() as any;
		}
	);
	vi.spyOn(consultants, 'fetchAgencyConsultantList').mockResolvedValue([
		{
			consultantId: 'c-2',
			displayName: 'Sophie Super',
			username: 'sophie.super',
			matrixUserId: '@sophie.super:beratung.local'
		}
	] as any);

	const openMentions = renderComposer(client, {
		activeSession: {
			...session,
			isGroup: false,
			isSession: true,
			item: {
				...session.item,
				agencyId: 1,
				conversationType: Modality.AGENCY_COUNSELLING
			}
		},
		targetRoomId: SIDE_ROOM_ID
	});
	const listText = await openMentions();

	await waitFor(() =>
		expect(consultants.fetchAgencyConsultantList).toHaveBeenCalled()
	);
	await act(async () => {});
	expect(listText()).not.toContain(en.message.mention.notInChat);

	await act(async () => finishLoading());

	await waitFor(() => expect(listText()).toMatch(/Sophie Super/));
	expect(listText()).not.toContain(en.message.mention.notInChat);
});
