import { describe, expect, it } from 'vite-plus/test';
import { tenantLanguages } from './tenantLanguages';

describe('tenantLanguages (#1257)', () => {
	it('keeps the Träger to its own languages', () => {
		expect(tenantLanguages(['de', 'en', 'ru'], 'de')).toEqual([
			'de',
			'en',
			'ru',
			'de@informal'
		]);
	});

	it('drops informal German together with German', () => {
		expect(tenantLanguages(['en', 'ru', 'de@informal'], 'de')).toEqual([
			'en',
			'ru'
		]);
	});

	it('offers German when the list is empty', () => {
		expect(tenantLanguages([], 'de')).toEqual(['de', 'de@informal']);
	});

	it('leaves the app configuration alone without a list', () => {
		expect(tenantLanguages(undefined, 'de')).toBeNull();
	});
});
