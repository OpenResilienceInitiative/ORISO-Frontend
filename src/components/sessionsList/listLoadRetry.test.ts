// @vitest-environment oriso-jsdom
import { describe, expect, it } from 'vite-plus/test';
import { FETCH_ERRORS } from '../../api/fetchData';
import {
	classifyListLoadError,
	LIST_RETRY_DELAYS_MS,
	listRetryDelay
} from './listLoadRetry';

describe('listRetryDelay', () => {
	it('backs off and caps at the last step', () => {
		expect(listRetryDelay(0)).toBe(3_000);
		expect(listRetryDelay(1)).toBe(6_000);
		expect(listRetryDelay(99)).toBe(
			LIST_RETRY_DELAYS_MS[LIST_RETRY_DELAYS_MS.length - 1]
		);
		expect(listRetryDelay(-1)).toBe(3_000);
	});
});

describe('classifyListLoadError', () => {
	it('ignores replaced requests', () => {
		expect(classifyListLoadError(new Error(FETCH_ERRORS.ABORT))).toBe(
			'ignore'
		);
	});
	it('treats 204 as a real empty list', () => {
		expect(classifyListLoadError(new Error(FETCH_ERRORS.EMPTY))).toBe(
			'empty'
		);
	});
	it.each([
		FETCH_ERRORS.TIMEOUT,
		FETCH_ERRORS.GATEWAY_TIMEOUT,
		FETCH_ERRORS.CATCH_ALL,
		'Failed to fetch'
	])('treats %s as a failed source', (message) => {
		expect(classifyListLoadError(new Error(message))).toBe('failed');
	});
});
