import { AltchaChallenge, findAltchaNumber } from './altchaSolver';

const findInWorker = (challenge: AltchaChallenge): Promise<number | null> =>
	new Promise((resolve, reject) => {
		const worker = new Worker(
			new URL('./altchaSolver.worker.ts', import.meta.url),
			{ type: 'module' }
		);
		worker.onmessage = (event: MessageEvent<number | null>) => {
			worker.terminate();
			resolve(event.data);
		};
		worker.onerror = () => {
			worker.terminate();
			reject(new Error('The ALTCHA worker failed'));
		};
		worker.postMessage(challenge);
	});

/**
 * Solves the challenge without anything to see or click, so there is nothing a
 * keyboard or screen-reader user could get stuck on. Uses a worker of our own
 * origin, or the page itself where workers are not available.
 *
 * @returns the ALTCHA payload the server checks: base64 of the solved challenge
 */
export const solveAltchaChallenge = async (
	challenge: AltchaChallenge
): Promise<string> => {
	const number = await (typeof Worker === 'undefined'
		? findAltchaNumber(challenge)
		: findInWorker(challenge).catch(() => findAltchaNumber(challenge)));
	if (number === null)
		throw new Error('The ALTCHA challenge has no solution');
	const { algorithm, challenge: hash, salt, signature } = challenge;
	return btoa(
		JSON.stringify({ algorithm, challenge: hash, number, salt, signature })
	);
};
