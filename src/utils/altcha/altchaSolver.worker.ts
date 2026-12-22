import { findAltchaNumber } from './altchaSolver';

/** Keeps the page responsive while the proof of work is calculated. */
self.onmessage = async (event: MessageEvent) => {
	self.postMessage(await findAltchaNumber(event.data));
};
