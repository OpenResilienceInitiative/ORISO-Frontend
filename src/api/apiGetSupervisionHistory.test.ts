// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	apiGetSupervisionHistory,
	isNoSupervisionHistory
} from './apiGetSupervisionHistory';

describe('apiGetSupervisionHistory', () => {
	afterEach(() => vi.unstubAllGlobals());

	it.each([
		[403, true],
		[404, true],
		[405, true],
		[500, false],
		[503, false]
	])('reads HTTP %i as "nothing here": %s', async (status, nothing) => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => new Response(null, { status }))
		);
		const failure = await apiGetSupervisionHistory(7).then(
			() => null,
			(error) => error
		);
		expect(failure).not.toBeNull();
		expect(isNoSupervisionHistory(failure)).toBe(nothing);
	});
});
