// @vitest-environment oriso-jsdom
import { useRef } from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { useLoginThread } from './useLoginThread';

const runtime = vi.hoisted(() => {
	let open = () => {};
	const loaded = new Promise<void>((resolve) => (open = resolve));
	return { loaded, open: () => open(), reveal: vi.fn() };
});
vi.mock('./loginThread', async () => {
	await runtime.loaded;
	return { revealLoginCode: runtime.reveal };
});
vi.mock('./threadSupport', () => ({
	loginThreadSupport: () => 'thread',
	watchThreadSupport: () => () => undefined
}));

const Form = () => {
	const ref = useRef<HTMLDivElement>(null);
	useLoginThread(ref, false, true);
	return (
		<div ref={ref}>
			<div className="loginForm__otp">
				<input aria-label="code" />
			</div>
		</div>
	);
};

describe('the one-time code field while its drawing still loads', () => {
	beforeEach(() => void vi.useFakeTimers());
	afterEach(() => {
		cleanup();
		vi.useRealTimers();
	});
	const shown = () => {
		const { container } = render(<Form />);
		return {
			row: container.querySelector<HTMLElement>('.loginForm__otp')!,
			input: container.querySelector('input')!
		};
	};

	it('shows itself when the drawing takes too long', () => {
		const { row } = shown();
		expect(row.dataset.reveal).toBe('');
		act(() => void vi.advanceTimersByTime(800));
		expect(row.dataset.reveal).toBeUndefined();
	});

	it('shows itself as soon as the person types, and stays', async () => {
		const { row, input } = shown();
		fireEvent.input(input, { target: { value: '4' } });
		expect(row.dataset.reveal).toBeUndefined();
		runtime.open();
		await act(() => vi.dynamicImportSettled());
		expect(runtime.reveal).not.toHaveBeenCalled();
	});
});
