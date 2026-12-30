// @vitest-environment oriso-jsdom
import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import type { AltchaChallenge } from './altchaSolver';
import { findAltchaNumber } from './altchaSolver';
import { solveAltchaChallenge } from './solveAltchaChallenge';

const SALT = '00112233445566778899aabb?expires=1798020000&';

const challengeFor = (number: number, maxnumber = 200): AltchaChallenge => ({
	algorithm: 'SHA-256',
	challenge: createHash('sha256').update(`${SALT}${number}`).digest('hex'),
	maxnumber,
	salt: SALT,
	signature: 'signed-by-the-server'
});

const solved = (payload: string) => JSON.parse(atob(payload));

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('findAltchaNumber', () => {
	it.each([0, 137, 200])('finds %i, both ends included', async (number) => {
		expect(await findAltchaNumber(challengeFor(number))).toBe(number);
	});

	it('gives up at maxnumber', async () => {
		expect(await findAltchaNumber(challengeFor(201))).toBeNull();
	});
});

describe('solveAltchaChallenge', () => {
	it('hands the signed challenge back with the number, as ALTCHA expects', async () => {
		vi.stubGlobal('Worker', undefined);

		expect(solved(await solveAltchaChallenge(challengeFor(42)))).toEqual({
			algorithm: 'SHA-256',
			challenge: challengeFor(42).challenge,
			number: 42,
			salt: SALT,
			signature: 'signed-by-the-server'
		});
	});

	it('calculates in a worker and ends it afterwards', async () => {
		const terminate = vi.fn();
		vi.stubGlobal(
			'Worker',
			class {
				onmessage: (event: { data: number }) => void;
				terminate = terminate;
				postMessage() {
					this.onmessage({ data: 7 });
				}
			}
		);

		expect(
			solved(await solveAltchaChallenge(challengeFor(42))).number
		).toBe(7);
		expect(terminate).toHaveBeenCalledOnce();
	});

	it('calculates on the page when the worker cannot start', async () => {
		vi.stubGlobal(
			'Worker',
			class {
				constructor() {
					throw new Error('blocked');
				}
			}
		);

		expect(
			solved(await solveAltchaChallenge(challengeFor(42))).number
		).toBe(42);
	});

	it('reports a challenge without a solution', async () => {
		vi.stubGlobal('Worker', undefined);

		await expect(solveAltchaChallenge(challengeFor(201))).rejects.toThrow();
	});
});
