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
const liveRoom = () => {
	const members = [
		{
			userId: '@alpaka.leon:beratung.local',
			name: 'Alpaka Leon',
			membership: 'join'
		},
		{
			userId: '@bruno.p:beratung.local',
			name: 'Bruno P.',
			membership: 'join'
		}
	];
	const listeners = new Map<string, Set<(...args: any[]) => void>>();
	const room = {
		roomId: ROOM_ID,
		getMembers: () => members,
		getJoinedMembers: () =>
			members.filter((member) => member.membership === 'join')
	};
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
			// What matrix-js-sdk re-emits on the client for a new member.
			listeners
				.get(RoomMemberEvent.Membership)
				?.forEach((fn) =>
					fn(
						{},
						{ roomId: ROOM_ID, userId, membership: 'join' },
						undefined
					)
				);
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
	localStorage.clear();
});

it('offers a Gesprächskreis member who joins after the composer opened (#2800)', async () => {
	const room = liveRoom();
	render(
		<I18nextProvider i18n={i18n}>
			<MemoryRouter>
				<SessionTypeContext.Provider
					value={{
						type: SESSION_LIST_TYPES.MY_SESSION,
						path: '/sessions'
					}}
				>
					<ComposerStoryDecorator activeSession={session}>
						<MatrixClientContext.Provider
							value={{
								matrixClientService: room.service as any,
								setMatrixClientService: () => {}
							}}
						>
							<MessageSubmitInterfaceComponent
								autoFocusEditor={false}
								placeholder="Synthetic message"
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

	let listText = await openMentions();
	await waitFor(() => expect(listText()).toMatch(/Leon/));
	expect(listText()).not.toMatch(/Carla/);
	await user.keyboard('{Escape}');

	act(() => room.join('@carla.c:beratung.local', 'Carla C.'));

	listText = await openMentions();
	await waitFor(() => expect(listText()).toMatch(/Carla|C\. C\./));
	expect(listText()).not.toMatch(/Abwesend/);
});
