// @vitest-environment oriso-jsdom
import * as React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import {
	act,
	cleanup,
	render,
	renderHook,
	screen
} from '@testing-library/react';

import { M3SnackbarHost } from '../m3Snackbar/M3SnackbarHost';
import { appSnackbarStack } from '../m3Snackbar/snackbarStack';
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
// A stack of its own per test file, so the real host can show what it holds.
vi.mock('../m3Snackbar/snackbarStack', async (importOriginal) => {
	const actual =
		await importOriginal<typeof import('../m3Snackbar/snackbarStack')>();
	return { ...actual, appSnackbarStack: actual.createSnackbarStack() };
});
vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));

const enqueueSnackbar = vi.spyOn(appSnackbarStack, 'enqueue');
const failedNotices = () =>
	appSnackbarStack
		.getSnapshot()
		.filter((entry) => entry.id.startsWith('passage-blur-failed'));
const wrapper = ({ children }: { children: React.ReactNode }) => (
	<>{children}</>
);

const moderator = {
	matrixRoomId: '!room:hs',
	activeSession: { consultant: { id: 'u-me' } },
	userData: { userId: 'u-me' },
	isConsultant: true,
	isSupervisorView: false
};

beforeEach(() => {
	cleanup();
	appSnackbarStack.clear();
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

		expect(enqueueSnackbar).toHaveBeenCalledWith(
			expect.objectContaining({
				id: expect.stringMatching(/^passage-blur-failed/),
				announcement:
					'message.selectionReply.blurFailed.title. message.selectionReply.blurFailed.text'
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
		expect(enqueueSnackbar).not.toHaveBeenCalled();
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
		const notice = enqueueSnackbar.mock.calls[0][0];
		// The app's error pop-up: it stays until it is dismissed.
		expect(notice.id).toMatch(/^passage-blur-failed/);
		expect(notice.autoHideDuration).toBeUndefined();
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
		expect(enqueueSnackbar).toHaveBeenCalledTimes(1);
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
		expect(enqueueSnackbar).toHaveBeenCalledTimes(2);
	});

	// #2322 follow-up to #2913: the notice must not outlive the problem.
	it('takes the error away once lifting the blur works after all', async () => {
		transport.redactMessage.mockRejectedValueOnce(new Error('network'));
		const { result } = renderHook(() => useSessionPassageBlur(moderator), {
			wrapper
		});

		await act(async () => {
			await result.current.onRemoveBlur!('$msg', '$blur');
		});
		expect(failedNotices()).toHaveLength(1);

		await act(async () => {
			await result.current.onRemoveBlur!('$msg', '$blur');
		});
		expect(failedNotices()).toHaveLength(0);
	});

	it('takes the error away once blurring works after all', async () => {
		transport.sendPassageBlur.mockRejectedValueOnce(new Error('403'));
		const { result } = renderHook(() => useSessionPassageBlur(moderator), {
			wrapper
		});
		const blurOnce = async () =>
			act(async () => {
				result.current.onBlurPassage!(
					{ eventId: '$msg' },
					{ start: 0, length: 3 }
				);
			});

		await blurOnce();
		expect(failedNotices()).toHaveLength(1);

		await blurOnce();
		expect(failedNotices()).toHaveLength(0);
	});

	it('keeps the error when something else works: another blur or another conversation', async () => {
		transport.redactMessage.mockRejectedValueOnce(new Error('network'));
		const { result } = renderHook(() => useSessionPassageBlur(moderator), {
			wrapper
		});
		const other = renderHook(
			() =>
				useSessionPassageBlur({
					...moderator,
					matrixRoomId: '!other:hs'
				}),
			{ wrapper }
		);

		await act(async () => {
			await result.current.onRemoveBlur!('$msg', '$blur');
		});
		await act(async () => {
			await result.current.onRemoveBlur!('$msg', '$another-blur');
			result.current.onBlurPassage!(
				{ eventId: '$msg' },
				{ start: 0, length: 3 }
			);
			await other.result.current.onRemoveBlur!('$msg', '$blur');
		});

		expect(failedNotices()).toHaveLength(1);
	});

	it('keeps a newer failure when an older attempt at the same blur works late', async () => {
		let finishSlowLift: (value: object) => void = () => undefined;
		transport.redactMessage
			.mockImplementationOnce(
				() => new Promise((resolve) => (finishSlowLift = resolve))
			)
			.mockRejectedValueOnce(new Error('network'));
		const { result } = renderHook(() => useSessionPassageBlur(moderator), {
			wrapper
		});

		let slowLift: Promise<void> = Promise.resolve();
		await act(async () => {
			slowLift = result.current.onRemoveBlur!('$msg', '$blur');
			await result.current.onRemoveBlur!('$msg', '$blur');
		});
		expect(failedNotices()).toHaveLength(1);

		await act(async () => {
			finishSlowLift({});
			await slowLift;
		});
		expect(failedNotices()).toHaveLength(1);
	});

	it('shows and announces a repeated failure afresh, still as one notice', async () => {
		transport.redactMessage.mockRejectedValue(new Error('network'));
		render(<M3SnackbarHost />);
		const { result } = renderHook(() => useSessionPassageBlur(moderator), {
			wrapper
		});
		const liftOnce = () =>
			act(async () => {
				await result.current.onRemoveBlur!('$msg', '$blur');
			});
		const announced = () => screen.getByRole('status').firstElementChild;

		await liftOnce();
		const firstNotice = screen.getByTestId('passage-blur-failed');
		const firstAnnouncement = announced();
		expect(firstAnnouncement?.textContent).toBe(
			'message.selectionReply.blurFailed.title. message.selectionReply.blurFailed.text'
		);

		await liftOnce();
		// One notice, but a new one: it slides in again and is read again.
		expect(screen.getAllByTestId('passage-blur-failed')).toHaveLength(1);
		expect(screen.getByTestId('passage-blur-failed')).not.toBe(firstNotice);
		expect(announced()).not.toBe(firstAnnouncement);
		expect(announced()?.textContent).toBe(firstAnnouncement?.textContent);
		expect(enqueueSnackbar).toHaveBeenCalledTimes(2);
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
