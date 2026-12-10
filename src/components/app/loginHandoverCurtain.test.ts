// @vitest-environment oriso-jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { captureLoginCurtain, readLoginCurtain } from './loginHandoverCurtain';

// Dark scheme before sign-in (#2688): the primary role is a pale pink tint,
// while the stage keeps its own deep brand red (`--stage-artwork-*`).
const DARK_PRIMARY = '#ffb3ad';
const DARK_PRIMARY_CONTAINER = '#93000a';
const DARK_PRIMARY_HOVER = '#ffdad6';
const STAGE_BRAND = '#7e0005';
const STAGE_CONTAINER = '#a5000a';
const STAGE_EDGE = '#4a0003';

const layout = (stageStyle: string) => {
	const root = document.createElement('div');
	root.className = 'stageLayout';
	root.style.cssText = `--m3-primary:${DARK_PRIMARY};--m3-primary-container:${DARK_PRIMARY_CONTAINER};--m3-primary-hover:${DARK_PRIMARY_HOVER}`;
	root.innerHTML = `<div class="stage stageLayout__stage" style="${stageStyle}"></div>`;
	document.body.append(root);
	const stage = root.querySelector<HTMLElement>('.stageLayout__stage')!;
	Object.defineProperty(stage, 'offsetWidth', { value: 400 });
	return root;
};

describe('captureLoginCurtain stage colours', () => {
	afterEach(() => {
		document.body.innerHTML = '';
	});

	it("takes the stage's own artwork colours, not the primary role", () => {
		const curtain = captureLoginCurtain(
			layout(
				`--stage-artwork-brand:${STAGE_BRAND};--stage-artwork-container:${STAGE_CONTAINER};--stage-artwork-edge:${STAGE_EDGE}`
			)
		);
		expect(curtain.stageColor).toBe(STAGE_BRAND);
		expect(curtain.stageTint).toBe(STAGE_CONTAINER);
		expect(curtain.stageShade).toBe(STAGE_EDGE);
		expect(JSON.stringify(curtain)).not.toContain(DARK_PRIMARY);
	});

	it('falls back to the primary role when the stage sets no artwork colours', () => {
		const curtain = captureLoginCurtain(layout(''));
		expect(curtain.stageColor).toBe(DARK_PRIMARY);
		expect(curtain.stageTint).toBe(DARK_PRIMARY_CONTAINER);
		expect(curtain.stageShade).toBe(DARK_PRIMARY_HOVER);
	});
});

describe('captureLoginCurtain form words (#2774)', () => {
	afterEach(() => {
		document.body.innerHTML = '';
		vi.restoreAllMocks();
	});

	it('carries where the words stood and how long they were, never their text', () => {
		const root = layout('');
		root.insertAdjacentHTML(
			'beforeend',
			`<div class="loginForm"><div class="loginForm__pane--login">
				<h2>Anmelden</h2>
				<label>Benutzername</label>
				<input class="MuiOutlinedInput-input" value="hugo.simpson" />
				<a href="#">Passwort vergessen?</a>
			</div></div>`
		);
		for (const node of root.querySelectorAll<HTMLElement>('h2, label, a'))
			Object.defineProperty(node, 'offsetWidth', { value: 120 });
		vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
			DOMRect.fromRect({ x: 100, y: 90, width: 120, height: 18 })
		);
		const curtain = captureLoginCurtain(root);
		expect(curtain.marks?.map(({ n }) => n)).toEqual([8, 12, 19]);
		const sent = JSON.stringify(curtain);
		for (const text of ['Anmelden', 'Benutzername', 'vergessen', 'hugo'])
			expect(sent).not.toContain(text);
		expect(readLoginCurtain(JSON.parse(sent))?.marks).toHaveLength(3);
	});

	it('drops marks without a sane place or length', () => {
		const curtain = captureLoginCurtain(layout(''));
		const read = readLoginCurtain({
			...curtain,
			marks: [
				{ x: 1, y: 1, w: 10, h: 2, n: 5 },
				{ x: 1, y: 1, w: 10, h: 2, n: 500 },
				{ x: -4, y: 1, w: 10, h: 2, n: 5 },
				{ x: 1, y: 1, w: 10, h: 2, n: 'abc' }
			]
		});
		expect(read?.marks).toEqual([{ x: 1, y: 1, w: 10, h: 2, n: 5 }]);
	});
});
