// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, expect, it, vi } from 'vite-plus/test';

/* The page a registration opens follows the device scheme from its
   first frame, as the sign-in pages do, so a dark device does not flash light
   between the registration and the app. */
const html = readFileSync(resolve(__dirname, 'app.html'), 'utf8');
const firstPaint = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
	.map(([, script]) => script)
	.find((script) => script.includes('data-oriso-system-login'));

const paint = (path: string) => {
	window.history.replaceState(null, '', path);
	document.documentElement.removeAttribute('data-oriso-system-login');
	const script = document.createElement('script');
	script.textContent = firstPaint ?? '';
	document.head.append(script);
	script.remove();
	return document.documentElement.hasAttribute('data-oriso-system-login');
};

afterEach(() => {
	sessionStorage.clear();
	vi.restoreAllMocks();
});

it('follows the device on the first frame after a registration', () => {
	sessionStorage.setItem('onlineBeratung_postRegistrationLoader', 'true');
	expect(paint('/app?gcid=1')).toBe(true);
});

it('keeps the app page on its own scheme without a registration', () => {
	expect(paint('/app?gcid=1')).toBe(false);
	expect(paint('/login')).toBe(true);
});

it('still marks the sign-in pages when storage is blocked', () => {
	vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
		throw new Error('blocked');
	});
	expect(paint('/login')).toBe(true);
	expect(paint('/app')).toBe(false);
});
