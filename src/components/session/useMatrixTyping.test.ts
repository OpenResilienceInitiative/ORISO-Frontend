// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import {
	MATRIX_TYPING_TIMEOUT_MS,
	MATRIX_TYPING_TRIGGER_MS,
	useMatrixTyping
} from './useMatrixTyping';
import { MATRIX_TYPING_SERVER_TIMEOUT_MS } from '../../services/matrixTypingTimeout';

const transport = vi.hoisted(() => ({
	sendTyping: vi.fn(async () => undefined)
}));

vi.mock('../../services/chatTransportService', () => ({
	chatTransportService: transport
}));

const ROOM = '!room:matrix.example';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
	vi.useRealTimers();
	vi.clearAllMocks();
});

describe('useMatrixTyping (#1824, D3: the chat typing rule, shared)', () => {
	it('announces typing once per trigger window and ends it after idle time', () => {
		const { result } = renderHook(() => useMatrixTyping(ROOM));
		act(() => {
			result.current(false);
			result.current(false);
		});
		expect(transport.sendTyping).toHaveBeenCalledTimes(1);
		expect(transport.sendTyping).toHaveBeenLastCalledWith(ROOM, true);

		act(() => vi.advanceTimersByTime(3200));
		expect(transport.sendTyping).toHaveBeenLastCalledWith(ROOM, false);
	});

	it('renews the announcement while typing continues', () => {
		const { result } = renderHook(() => useMatrixTyping(ROOM));
		act(() => result.current(false));
		act(() => vi.advanceTimersByTime(1500));
		act(() => result.current(false));
		expect(
			transport.sendTyping.mock.calls.filter(([, typing]) => typing)
		).toHaveLength(2);
	});

	it('ends typing shortly after the field is cleared', () => {
		const { result } = renderHook(() => useMatrixTyping(ROOM));
		act(() => result.current(false));
		act(() => result.current(true));
		act(() => vi.advanceTimersByTime(250));
		expect(transport.sendTyping).toHaveBeenLastCalledWith(ROOM, false);
	});

	it('sends to an explicit room when given one', () => {
		const { result } = renderHook(() => useMatrixTyping(ROOM));
		act(() => result.current(false, '!side:matrix.example'));
		expect(transport.sendTyping).toHaveBeenLastCalledWith(
			'!side:matrix.example',
			true
		);
	});

	it('ends a running announcement when the room changes or the view closes', () => {
		const { result, rerender, unmount } = renderHook(
			({ room }) => useMatrixTyping(room),
			{ initialProps: { room: ROOM } }
		);
		act(() => result.current(false));
		rerender({ room: '!other:matrix.example' });
		expect(transport.sendTyping).toHaveBeenLastCalledWith(ROOM, false);
		act(() => result.current(false));
		unmount();
		expect(transport.sendTyping).toHaveBeenLastCalledWith(
			'!other:matrix.example',
			false
		);
	});

	it('does nothing without a room', () => {
		const { result } = renderHook(() => useMatrixTyping(null));
		act(() => result.current(false));
		expect(transport.sendTyping).not.toHaveBeenCalled();
	});

	it('never breaks the view when the client cannot announce typing', () => {
		transport.sendTyping.mockImplementation(() => {
			throw new TypeError('sendTyping is not a function');
		});
		const { result, unmount } = renderHook(() => useMatrixTyping(ROOM));
		expect(() => act(() => result.current(false))).not.toThrow();
		expect(() => unmount()).not.toThrow();
		transport.sendTyping.mockImplementation(async () => undefined);
	});

	it('ends the previous room when the same composer moves to another room', () => {
		const { result } = renderHook(() => useMatrixTyping(ROOM));
		act(() => result.current(false));
		act(() => result.current(false, '!team:matrix.example'));
		expect(transport.sendTyping).toHaveBeenCalledWith(ROOM, false);
		expect(transport.sendTyping).toHaveBeenLastCalledWith(
			'!team:matrix.example',
			true
		);
	});

	it('ends typing when the page goes away', () => {
		const { result } = renderHook(() => useMatrixTyping(ROOM));
		act(() => result.current(false));
		expect(transport.sendTyping).toHaveBeenLastCalledWith(ROOM, true);

		act(() => {
			window.dispatchEvent(new Event('pagehide'));
		});
		expect(transport.sendTyping).toHaveBeenLastCalledWith(ROOM, false);
	});

	it('keeps the server timeout above the sender re-announce window', () => {
		// The sender re-announces at most every TRIGGER ms and ends typing
		// TIMEOUT ms after the last keystroke; a shorter server timeout would
		// drop someone who is still typing.
		expect(MATRIX_TYPING_SERVER_TIMEOUT_MS).toBeGreaterThan(
			MATRIX_TYPING_TIMEOUT_MS + MATRIX_TYPING_TRIGGER_MS
		);
	});
});
