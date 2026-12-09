// @vitest-environment oriso-jsdom
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { holdScroll } from './holdScroll';

describe('holdScroll (#2774)', () => {
	afterEach(() => {
		document.body.innerHTML = '';
	});

	it('puts a scroll box back while held, and lets go afterwards', () => {
		document.body.innerHTML =
			'<div id="box"><form id="form"><button>Anmelden</button></form></div>';
		const box = document.getElementById('box')!;
		const release = holdScroll(document.getElementById('form')!);
		box.scrollTop = 230;
		box.dispatchEvent(new Event('scroll'));
		expect(box.scrollTop).toBe(0);
		release();
		box.scrollTop = 120;
		box.dispatchEvent(new Event('scroll'));
		expect(box.scrollTop).toBe(120);
	});
});
