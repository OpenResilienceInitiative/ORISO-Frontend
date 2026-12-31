// @vitest-environment oriso-jsdom
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import type { LoginThread } from './loginThread';
import type { ThreadFromWorker } from './loginThread.worker';
import type { ThreadGlyph } from './threadScene';

const glyph = (typed: boolean): ThreadGlyph => ({
	x: 1.23456,
	y: 1,
	w: 1,
	h: 1,
	size: 10,
	weight: '400',
	back: '#fff',
	typed
});

vi.mock('./threadCollect', () => ({
	collectThreadScene: () => ({
		width: window.innerWidth,
		height: 100,
		glyphs: [glyph(true), glyph(false)]
	})
}));

class FakeWorker {
	static last: FakeWorker;
	onmessage: ((event: { data: ThreadFromWorker }) => void) | null = null;
	onerror: (() => void) | null = null;
	posted: { type: string }[] = [];
	terminate = vi.fn();
	constructor() {
		FakeWorker.last = this;
	}
	postMessage(message: { type: string }) {
		this.posted.push(message);
	}
	say(data: ThreadFromWorker) {
		this.onmessage?.({ data });
	}
}

const READY: ThreadFromWorker = {
	type: 'ready',
	url: 'http://localhost/thread.js',
	module: true
};

describe('startLoginThread', () => {
	let form: HTMLElement;
	let thread: LoginThread;
	const onFail = vi.fn();
	const begin = async () => {
		const { startLoginThread } = await import('./loginThread');
		thread = startLoginThread(form, performance.now(), onFail)!;
		return thread;
	};
	const layer = () =>
		document.querySelector<HTMLElement>('.loginThreadLayer');

	beforeEach(() => {
		vi.useFakeTimers();
		vi.stubGlobal('Worker', FakeWorker);
		HTMLCanvasElement.prototype.transferControlToOffscreen = () =>
			({}) as OffscreenCanvas;
		form = document.createElement('div');
		document.body.append(form);
		onFail.mockReset();
	});
	afterEach(() => {
		thread?.stop(false);
		document.body.innerHTML = '';
		vi.useRealTimers();
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it('gives way to the calm button when no first frame comes', async () => {
		await begin();
		vi.advanceTimersByTime(1500);
		expect(onFail).toHaveBeenCalledOnce();
		expect(FakeWorker.last.terminate).toHaveBeenCalled();
	});

	it('seals the values even when the first frame is still to come', async () => {
		const thread = await begin();
		thread.seal();
		expect(form.dataset.sealed).toBe('');
		expect(FakeWorker.last.posted.at(-1)).toEqual({ type: 'seal' });
	});

	it('gives way when the device draws too slowly', async () => {
		await begin();
		FakeWorker.last.say(READY);
		vi.advanceTimersByTime(5000);
		expect(onFail).not.toHaveBeenCalled();
		FakeWorker.last.say({ type: 'perf', frameMs: 20, intervalMs: 50 });
		expect(onFail).toHaveBeenCalledOnce();
	});

	it('hands on the drawing without what the person typed', async () => {
		const thread = await begin();
		expect(thread.mark()).toBeUndefined();
		FakeWorker.last.say(READY);
		expect(thread.mark()).toMatchObject({
			worker: READY.url,
			module: true,
			shift: { x: 0, y: 0 },
			scene: { glyphs: [{ typed: false, x: 1.2 }] }
		});
	});

	it('stays on the form when the page moves, and ends when it is turned', async () => {
		const thread = await begin();
		FakeWorker.last.say(READY);
		vi.spyOn(form, 'getBoundingClientRect').mockReturnValue(
			DOMRect.fromRect({ x: 0, y: -40 })
		);
		window.dispatchEvent(new Event('scroll'));
		expect(layer()!.style.transform).toBe('translate(0px, -40px)');
		expect(thread.mark()!.shift).toEqual({ x: 0, y: -40 });
		expect(onFail).not.toHaveBeenCalled();

		vi.stubGlobal('innerWidth', window.innerWidth - 200);
		window.dispatchEvent(new Event('resize'));
		expect(onFail).toHaveBeenCalledOnce();
	});

	it('leaves no layer behind when the worker cannot be created', async () => {
		vi.stubGlobal(
			'Worker',
			class {
				constructor() {
					throw new Error('blocked');
				}
			}
		);
		await expect(begin()).rejects.toThrow('blocked');
		expect(layer()).toBeNull();
	});

	it('leaves nothing behind once it is stopped', async () => {
		const thread = await begin();
		FakeWorker.last.say(READY);
		thread.stop(false);
		vi.advanceTimersByTime(5000);
		window.dispatchEvent(new Event('resize'));
		expect(layer()).toBeNull();
		expect(form.dataset.thread).toBeUndefined();
		expect(onFail).not.toHaveBeenCalled();
	});
});
