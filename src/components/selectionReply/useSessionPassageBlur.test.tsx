// @vitest-environment oriso-jsdom
import * as React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { act, renderHook } from '@testing-library/react';

import { NotificationsContext } from '../../globalState';
import { useSessionPassageBlur } from './useSessionPassageBlur';

const transport = vi.hoisted(() => ({
	sendPassageBlur: vi.fn(),
	redactMessage: vi.fn(),
	getMatrixRoom: vi.fn()
}));
vi.mock('../../services/chatTransportService', () => ({
	chatTransportService: transport
}));
const repair = vi.hoisted(() => vi.fn());
vi.mock('../../api/apiGroupChatRoles', () => ({
	apiRepairGroupModeratorPower: repair
}));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));

const addNotification = vi.fn();
const wrapper = ({ children }: { children: React.ReactNode }) => (
	<NotificationsContext.Provider value={{ addNotification } as any}>
		{children}
	</NotificationsContext.Provider>
);

const moderator = {
	matrixRoomId: '!room:hs',
	activeSession: { consultant: { id: 'u-me' } },
	userData: { userId: 'u-me' },
	isConsultant: true,
	isSupervisorView: false
};

beforeEach(() => {
	vi.clearAllMocks();
	transport.sendPassageBlur.mockResolvedValue({ event_id: '$blur' });
	transport.redactMessage.mockResolvedValue({});
	repair.mockResolvedValue(undefined);
});

const forbidden = () =>
	Object.assign(new Error('M_FORBIDDEN'), {
		errcode: 'M_FORBIDDEN',
		httpStatus: 403
	});

const coModerator = {
	matrixRoomId: '!group:hs',
	activeSession: {
		isGroup: true,
		item: { id: 18, moderators: ['u-owner', 'u-me'] }
	},
	userData: { userId: 'u-me' },
	isConsultant: true,
	isSupervisorView: false
};

describe('useSessionPassageBlur', () => {
	it('sends the position of a marked passage as a blur', async () => {
		const { result } = renderHook(() => useSessionPassageBlur(moderator), {
			wrapper
		});
		expect(result.current.canBlur).toBe(true);

		await act(async () => {
			result.current.onBlurPassage!(
				{ eventId: '$msg' },
				{ start: 4, length: 9 }
			);
		});

		expect(transport.sendPassageBlur).toHaveBeenCalledWith({
			matrixRoomId: '!room:hs',
			targetEventId: '$msg',
			start: 4,
			length: 9
		});
	});

	it('lifts a blur by redacting its event and names who blurred it', async () => {
		transport.getMatrixRoom.mockReturnValue({
			getMember: (id: string) =>
				id === '@mod:hs' ? { name: 'Krusty' } : null
		});
		const { result } = renderHook(
			() =>
				useSessionPassageBlur({
					...moderator,
					blurSenders: new Map([['$blur', '@mod:hs']])
				}),
			{ wrapper }
		);

		expect(result.current.blurredByFor('$msg', '$blur')).toBe('Krusty');
		await act(async () => {
			result.current.onRemoveBlur!('$msg', '$blur');
		});
		expect(transport.redactMessage).toHaveBeenCalledWith({
			matrixRoomId: '!room:hs',
			targetEventId: '$blur',
			// #2494 *9: the chat shows "Schwärzung aufgehoben", not "gelöscht".
			reason: 'org.oriso.passage_blur.removed $msg'
		});
	});

	it('says so when the blur could not be saved', async () => {
		transport.sendPassageBlur.mockRejectedValue(new Error('403'));
		const { result } = renderHook(() => useSessionPassageBlur(moderator), {
			wrapper
		});

		await act(async () => {
			result.current.onBlurPassage!(
				{ eventId: '$msg' },
				{ start: 0, length: 3 }
			);
		});

		expect(addNotification).toHaveBeenCalledWith(
			expect.objectContaining({
				notificationType: 'error',
				title: 'message.selectionReply.blurFailed.title'
			})
		);
	});

	// #2322: a group room made before moderators held the Matrix level
	// refuses a co-moderator who lifts someone else's blur.
	it('repairs the group room levels and lifts the blur again when Matrix refuses a co-moderator', async () => {
		transport.redactMessage
			.mockRejectedValueOnce(forbidden())
			.mockResolvedValueOnce({});
		const { result } = renderHook(
			() => useSessionPassageBlur(coModerator),
			{
				wrapper
			}
		);

		await act(async () => {
			await result.current.onRemoveBlur!('$msg', '$blur');
		});

		expect(repair).toHaveBeenCalledWith(18);
		expect(transport.redactMessage).toHaveBeenCalledTimes(2);
		expect(addNotification).not.toHaveBeenCalled();
	});

	it('keeps a lasting error in view when the blur still cannot be lifted', async () => {
		transport.redactMessage.mockRejectedValue(forbidden());
		const { result } = renderHook(
			() => useSessionPassageBlur(coModerator),
			{
				wrapper
			}
		);

		await act(async () => {
			await result.current.onRemoveBlur!('$msg', '$blur');
		});

		expect(transport.redactMessage).toHaveBeenCalledTimes(2);
		const notice = addNotification.mock.calls[0][0];
		expect(notice).toMatchObject({
			notificationType: 'error',
			announce: 'alert',
			title: 'message.selectionReply.blurFailed.title'
		});
		// A notice with an id has no auto-close: it stays until dismissed.
		expect(notice.id).toBeTruthy();
		expect(notice.timeout).toBeUndefined();
	});

	it('says so when the repair itself fails, without lifting again', async () => {
		transport.redactMessage.mockRejectedValue(forbidden());
		repair.mockRejectedValue(new Error('502'));
		const { result } = renderHook(
			() => useSessionPassageBlur(coModerator),
			{
				wrapper
			}
		);

		await act(async () => {
			await result.current.onRemoveBlur!('$msg', '$blur');
		});

		expect(transport.redactMessage).toHaveBeenCalledTimes(1);
		expect(addNotification).toHaveBeenCalledTimes(1);
	});

	it('repairs nothing outside a group or on another failure', async () => {
		transport.redactMessage.mockRejectedValue(forbidden());
		const oneToOne = renderHook(() => useSessionPassageBlur(moderator), {
			wrapper
		});
		await act(async () => {
			await oneToOne.result.current.onRemoveBlur!('$msg', '$blur');
		});

		transport.redactMessage.mockRejectedValue(new Error('network'));
		const group = renderHook(() => useSessionPassageBlur(coModerator), {
			wrapper
		});
		await act(async () => {
			await group.result.current.onRemoveBlur!('$msg', '$blur');
		});

		expect(repair).not.toHaveBeenCalled();
		expect(addNotification).toHaveBeenCalledTimes(2);
	});

	it('offers nothing to an advice seeker', () => {
		const { result } = renderHook(
			() => useSessionPassageBlur({ ...moderator, isConsultant: false }),
			{ wrapper }
		);
		expect(result.current.canBlur).toBe(false);
		expect(result.current.onBlurPassage).toBeUndefined();
		expect(result.current.onRemoveBlur).toBeUndefined();
	});
});
