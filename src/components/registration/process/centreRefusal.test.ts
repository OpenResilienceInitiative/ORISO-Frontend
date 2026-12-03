import { describe, expect, it } from 'vite-plus/test';
import {
	CENTRE_REFUSED_MESSAGE,
	CENTRE_REFUSED_STATE,
	isCentreRefusal,
	isCentreRefusedState
} from './centreRefusal';

const response = (status: number, body: string) =>
	new Response(body, { status });

describe('isCentreRefusal', () => {
	it('recognises the 400 that refuses the chosen centre', async () => {
		expect(
			await isCentreRefusal(
				response(
					400,
					JSON.stringify({ message: CENTRE_REFUSED_MESSAGE })
				)
			)
		).toBe(true);
	});

	it('leaves other refusals to the generic handling', async () => {
		expect(
			await isCentreRefusal(
				response(400, JSON.stringify({ message: 'BAD_REQUEST' }))
			)
		).toBe(false);
		expect(await isCentreRefusal(response(400, 'not json'))).toBe(false);
		expect(
			await isCentreRefusal(
				response(
					409,
					JSON.stringify({ message: CENTRE_REFUSED_MESSAGE })
				)
			)
		).toBe(false);
		expect(await isCentreRefusal(new Error('timeout'))).toBe(false);
	});

	it('leaves the body readable for later handlers', async () => {
		const refused = response(
			400,
			JSON.stringify({ message: CENTRE_REFUSED_MESSAGE })
		);
		await isCentreRefusal(refused);
		expect(refused.bodyUsed).toBe(false);
	});
});

describe('isCentreRefusedState', () => {
	it('reads the navigation state the refusal leaves', () => {
		expect(isCentreRefusedState(CENTRE_REFUSED_STATE)).toBe(true);
		expect(isCentreRefusedState(null)).toBe(false);
		expect(isCentreRefusedState({ centreRefused: 'yes' })).toBe(false);
	});
});
