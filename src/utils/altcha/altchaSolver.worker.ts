import { findAltchaNumber } from './altchaSolver';

/** Keeps the page responsive while the proof of work is calculated. */
globalThis.onmessage = async (event: MessageEvent) => {
	globalThis.postMessage(await findAltchaNumber(event.data));
};
