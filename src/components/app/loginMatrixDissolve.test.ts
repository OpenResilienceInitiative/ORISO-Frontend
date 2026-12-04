// @vitest-environment oriso-jsdom

import { afterEach, expect, it, vi } from 'vite-plus/test';
import { LOGIN_MATRIX_TIMING, startLoginMatrix } from './loginMatrixDissolve';

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	document.body.replaceChildren();
});

/** jsdom has no layout; every element counts as rendered. */
const render = () =>
	vi
		.spyOn(Element.prototype, 'getClientRects')
		.mockReturnValue([{}] as unknown as DOMRectList);

const at = (glyph: Element) =>
	Number((glyph as HTMLElement).style.getPropertyValue('--at'));

it('re-encodes the real text and the typed values in place, leaves heading and button to the step words, keeps going in long waits, and restores everything exactly', () => {
	render();
	let nextFrame: FrameRequestCallback | undefined;
	vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
		nextFrame = callback;
		return 1;
	});
	vi.stubGlobal('cancelAnimationFrame', () => {
		nextFrame = undefined;
	});
	const form = document.createElement('form');
	form.innerHTML = `
		<h2><span>Anmelden</span></h2>
		<label for="pass">Passwort</label>
		<div class="MuiOutlinedInput-root"><span class="MuiInputAdornment-positionStart"><svg></svg></span><input id="pass" type="password"><fieldset><legend><span>Passwort</span></legend></fieldset></div>
		<p>Code <b>prüfen</b></p>
		<span class="notranslate">​</span>
		<button type="submit"><span>Anmelden</span></button>
	`;
	document.body.append(form);
	const before = form.innerHTML;
	const input = form.querySelector('input')!;
	// The animation may count the typed characters, but never writes them
	// anywhere and never changes the value.
	Object.defineProperty(input, 'value', {
		get: () => 'secret-name',
		set: () => {
			throw new Error('Animation wrote a credential');
		}
	});
	const button = form.querySelector('button')!;
	const heading = form.querySelector('h2 span')!;
	const headingText = heading.firstChild;

	let t0 = 0;
	const frame = (ms: number) => nextFrame?.(t0 + ms);
	for (let attempt = 0; attempt < 2; attempt++) {
		t0 = performance.now();
		const scene = startLoginMatrix(form);
		// The submit frame stays short: nothing is built on it.
		expect(form.innerHTML).toBe(before);

		// Frame 1: what is being sent turns first, one sign per character.
		frame(16);
		const row = form.querySelector('.loginMatrixValue')!;
		expect(row.getAttribute('aria-hidden')).toBe('true');
		expect(row.children).toHaveLength('secret-name'.length);
		expect(form.innerHTML).not.toContain('secret');

		// Frame 2: every readable line follows, at random places; the
		// heading and the button show the step words instead.
		frame(32);
		expect(form.querySelector('h2 .loginMatrixGlyph')).toBeNull();
		expect(button.querySelector('.loginMatrixGlyph')).toBeNull();
		const lines = ['label', 'p'].map((selector) =>
			Math.min(
				...[
					...form.querySelectorAll(`${selector} .loginMatrixGlyph`)
				].map(at)
			)
		);
		expect(Math.min(...lines)).toBeGreaterThanOrEqual(
			LOGIN_MATRIX_TIMING.lead - 50
		);

		// Frame 3: the field's icon and outline are redrawn as signs.
		frame(48);
		const field = form.querySelector<HTMLElement>(
			'.MuiOutlinedInput-root'
		)!;
		expect(field.dataset.matrixField).toBe('');
		expect(
			field.querySelector<HTMLElement>(
				'.MuiInputAdornment-positionStart'
			)!.dataset.grid
		).toMatch(/^.{3}\n.{3}\n.{3}$/u);
		const edge = field.querySelector('.loginMatrixEdge')!;
		expect(edge.getAttribute('aria-hidden')).toBe('true');
		expect(edge.textContent!.length).toBeGreaterThan(3);

		// Frame 4: the curtain of signs over the whole light area, behind
		// everything, hidden from assistive technology.
		frame(64);
		const rain = form.firstElementChild as HTMLElement;
		expect(rain.className).toBe('loginMatrixRain');
		expect(rain.getAttribute('aria-hidden')).toBe('true');
		expect(rain.style.width).toMatch(/px$/);
		expect(rain.style.getPropertyValue('--fall')).toMatch(/px$/);

		// Hidden copies, zero-width padding and inputs are left alone.
		expect(form.querySelector('legend .loginMatrixGlyph')).toBeNull();
		expect(form.querySelector('fieldset .loginMatrixGlyph')).toBeNull();
		expect(form.querySelector('.notranslate .loginMatrixGlyph')).toBeNull();
		// Each text becomes one inline box with its spaces, so a flex parent
		// still lays it out as one item.
		const code = form.querySelector('p')!.firstChild!.nextSibling!;
		expect(code.nodeName).toBe('SPAN');
		expect(code.textContent).toBe('Code ');
		// Letters stay in the DOM: the accessible text does not change.
		expect(button.textContent).toBe('Anmelden');
		expect(heading.firstChild).toBe(headingText);
		const signs = [...form.querySelectorAll<HTMLElement>('[data-digit]')];
		expect(signs.every(({ dataset }) => dataset.digit!.length === 1)).toBe(
			true
		);

		// Long waits: waves keep rattling through the settled signs, for as
		// long as the answer takes; pause stops them.
		const read = () => signs.map(({ dataset }) => dataset.digit).join('');
		let previous = read();
		for (const wait of [500, 5000, 20000]) {
			frame(scene.duration + wait);
			expect(read()).not.toBe(previous);
			previous = read();
		}
		scene.pause();
		frame(scene.duration + 30000);
		expect(read()).toBe(previous);

		scene.dispose();
		expect(form.innerHTML).toBe(before);
		expect(heading.firstChild).toBe(headingText);
	}
});

it('turns signs calmly: no sign changes faster than the rattle step', () => {
	render();
	let nextFrame: FrameRequestCallback | undefined;
	vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
		nextFrame = callback;
		return 1;
	});
	vi.stubGlobal('cancelAnimationFrame', () => {
		nextFrame = undefined;
	});
	const form = document.createElement('form');
	form.innerHTML = '<label>Benutzername oder E-Mail</label>';
	document.body.append(form);
	const t0 = performance.now();
	const scene = startLoginMatrix(form);
	for (const ms of [16, 32, 48, 64]) nextFrame?.(t0 + ms);
	const signs = [...form.querySelectorAll<HTMLElement>('[data-digit]')];
	const read = () => signs.map(({ dataset }) => dataset.digit).join('');
	const start = LOGIN_MATRIX_TIMING.lead + LOGIN_MATRIX_TIMING.scatter;
	nextFrame?.(t0 + start);
	const settled = read();
	// Frames in between the rattle step change nothing.
	for (let ms = 16; ms < LOGIN_MATRIX_TIMING.rattle; ms += 16) {
		nextFrame?.(t0 + start + ms);
		expect(read()).toBe(settled);
	}
	expect(LOGIN_MATRIX_TIMING.rattle).toBeGreaterThanOrEqual(120);
	scene.dispose();
});

it('fades out before it restores, and a new attempt finishes a fading scene at once', () => {
	render();
	vi.useFakeTimers({ toFake: ['setTimeout'] });
	let nextFrame: FrameRequestCallback | undefined;
	vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
		nextFrame = callback;
		return 1;
	});
	vi.stubGlobal('cancelAnimationFrame', () => {
		nextFrame = undefined;
	});
	const form = document.createElement('form');
	form.innerHTML = '<p>Passwort vergessen?</p>';
	document.body.append(form);
	const before = form.innerHTML;
	const glyphs = () => form.querySelectorAll('.loginMatrixGlyph').length;
	const rain = () => form.querySelectorAll('.loginMatrixRain').length;
	// Four frames build the whole scene: signs, values, outlines, rain.
	const build = () => {
		const t0 = performance.now();
		for (const ms of [16, 32, 48, 64]) nextFrame?.(t0 + ms);
		expect(glyphs()).toBeGreaterThan(0);
		expect(rain()).toBeGreaterThan(0);
	};
	try {
		// First, the calm way out: marked, then restored after the fade.
		let scene = startLoginMatrix(form);
		build();
		scene.leave();
		expect(form.dataset.matrixLeaving).toBe('');
		vi.advanceTimersByTime(LOGIN_MATRIX_TIMING.out + 50);
		expect(form.dataset.matrixLeaving).toBeUndefined();
		expect(form.innerHTML).toBe(before);

		// A new press during the fade: the old scene is gone before the new
		// one reads the text, so no sign is encoded twice.
		scene = startLoginMatrix(form);
		build();
		scene.leave();
		expect(glyphs()).toBeGreaterThan(0);
		const next = startLoginMatrix(form);
		expect(form.dataset.matrixLeaving).toBeUndefined();
		expect(glyphs()).toBe(0);
		expect(rain()).toBe(0);
		next.dispose();
		vi.advanceTimersByTime(LOGIN_MATRIX_TIMING.out + 50);
		expect(form.innerHTML).toBe(before);
	} finally {
		vi.useRealTimers();
	}
});
