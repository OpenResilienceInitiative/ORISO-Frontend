import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { reportCallError, toCallErrorReport } from './callErrorReport';
import {
	apiPostError,
	ERROR_LEVEL_ERROR,
	ERROR_LEVEL_WARN
} from '../../../api/apiPostError';

vi.mock('../../../api/apiPostError', () => ({
	ERROR_LEVEL_ERROR: 'ERROR',
	ERROR_LEVEL_WARN: 'WARN',
	apiPostError: vi.fn().mockResolvedValue({})
}));

describe('toCallErrorReport', () => {
	it('keeps the Element Call error code and category', () => {
		expect(
			toCallErrorReport({
				code: 'FAILED_TO_START_LIVEKIT',
				category: 'NETWORK_CONNECTIVITY'
			})
		).toEqual({
			code: 'FAILED_TO_START_LIVEKIT',
			category: 'NETWORK_CONNECTIVITY'
		});
	});

	it('drops everything that is not a code and category', () => {
		expect(
			toCallErrorReport({
				code: 'SFU_ERROR',
				category: 'SYSTEM_FAILURE',
				message:
					'helena@example.org could not join !room:oriso.example',
				userId: '@helena:oriso.example'
			})
		).toEqual({ code: 'SFU_ERROR', category: 'SYSTEM_FAILURE' });
	});

	it.each([
		['no data', undefined],
		['no code', { category: 'SYSTEM_FAILURE' }],
		['free text in code', { code: 'could not establish pc connection' }],
		['an id in code', { code: '@helena:oriso.example' }],
		['an over-long code', { code: 'A'.repeat(65) }],
		['a number as code', { code: 42 }],
		['an object as code', { code: { toString: () => 'x' } }],
		['a code that cannot become text', { code: { toString: null } }]
	])('rejects %s', (_label, data) => {
		expect(toCallErrorReport(data)).toBeNull();
	});

	it('passes on a list as the plain text it turns into, nothing more', () => {
		expect(toCallErrorReport({ code: ['SFU_ERROR'] })).toEqual({
			code: 'SFU_ERROR',
			category: 'UNKNOWN'
		});
	});

	it('reports a category that cannot become text as UNKNOWN', () => {
		expect(
			toCallErrorReport({
				code: 'SFU_ERROR',
				category: { toString: null }
			})
		).toEqual({ code: 'SFU_ERROR', category: 'UNKNOWN' });
	});

	it('reports an unusable category as UNKNOWN instead of passing it on', () => {
		expect(
			toCallErrorReport({
				code: 'SFU_ERROR',
				category: 'see helena@x.org'
			})
		).toEqual({ code: 'SFU_ERROR', category: 'UNKNOWN' });
	});
});

describe('reportCallError', () => {
	beforeEach(() => vi.mocked(apiPostError).mockClear());

	it('sends a failed call to the error intake with code and category only', () => {
		reportCallError({
			code: 'FAILED_TO_START_LIVEKIT',
			category: 'NETWORK_CONNECTIVITY'
		});

		expect(apiPostError).toHaveBeenCalledTimes(1);
		const [error] = vi.mocked(apiPostError).mock.calls[0];
		expect(error).toEqual({
			name: 'CallError',
			message:
				'Call failed: code=FAILED_TO_START_LIVEKIT category=NETWORK_CONNECTIVITY',
			level: ERROR_LEVEL_ERROR
		});
		// No stack: the report says where the call failed, not where the
		// host happened to be.
		expect(error.stack).toBeUndefined();
	});

	it('reports problems on the person’s own device as a warning', () => {
		reportCallError({
			code: 'MEDIA_PERMISSION_DENIED',
			category: 'CLIENT_CONFIGURATION'
		});

		expect(vi.mocked(apiPostError).mock.calls[0][0].level).toBe(
			ERROR_LEVEL_WARN
		);
	});

	it('sends nothing for data it cannot read', () => {
		reportCallError({ message: 'free text' });
		expect(apiPostError).not.toHaveBeenCalled();
	});
});
