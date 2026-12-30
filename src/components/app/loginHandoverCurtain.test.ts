// @vitest-environment oriso-jsdom
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { captureLoginCurtain } from './loginHandoverCurtain';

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
