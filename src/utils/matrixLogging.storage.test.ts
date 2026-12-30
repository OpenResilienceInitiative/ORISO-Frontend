// @vitest-environment oriso-jsdom

import { logger } from 'matrix-js-sdk/lib/logger';
import { beforeEach, describe, expect, it } from 'vite-plus/test';
import {
	configureMatrixLogging,
	resetMatrixLoggingForTests
} from './matrixLogging';

/* The SDK's real logger: it keeps levels in localStorage by logger name, and
   a room's logger carries the room id in its name. */
const storedLevels = () =>
	Object.keys(window.localStorage).filter((key) =>
		key.startsWith('loglevel')
	);

describe('matrixLogging in the browser storage', () => {
	beforeEach(() => {
		window.localStorage.clear();
		resetMatrixLoggingForTests();
	});

	it('stores nothing about the rooms a person has', () => {
		configureMatrixLogging();
		logger.getChild('[MatrixRTCSession !room:example.org]');

		expect(storedLevels()).toEqual([]);
	});

	it('removes what earlier versions stored, and nothing else', () => {
		window.localStorage.setItem(
			'loglevel:matrix-[MatrixRTCSession !old:example.org]',
			'ERROR'
		);
		window.localStorage.setItem('oriso.keep', 'yes');

		configureMatrixLogging();

		expect(storedLevels()).toEqual([]);
		expect(window.localStorage.getItem('oriso.keep')).toBe('yes');
	});
});
