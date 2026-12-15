import { describe, expect, it, vi } from 'vite-plus/test';
import { encodeUsername } from './encryptionHelpers';
import { isLoginOf } from './isLoginOf';

describe('isLoginOf', () => {
	it('matches the username regardless of case and spacing', () => {
		expect(isLoginOf(' Beraterin1 ', { username: 'beraterin1' })).toBe(
			true
		);
	});

	it('matches the decoded form of an encoded username', () => {
		expect(
			isLoginOf('beraterin1', { username: encodeUsername('beraterin1') })
		).toBe(true);
	});

	it('matches the local part of the Matrix ID', () => {
		expect(
			isLoginOf('beraterin1', {
				matrixUserId: '@beraterin1:oriso.invalid'
			})
		).toBe(true);
	});

	it('matches the decoded form of an encoded Matrix local part', () => {
		expect(
			isLoginOf('beraterin1', {
				matrixUserId: `@${encodeUsername('beraterin1')}:oriso.invalid`
			})
		).toBe(true);
	});

	it('matches an upper-case login under a Turkish locale', () => {
		const original = String.prototype.toLocaleLowerCase;
		const spy = vi
			.spyOn(String.prototype, 'toLocaleLowerCase')
			.mockImplementation(function (this: string) {
				return original.call(this, 'tr');
			});
		try {
			expect(isLoginOf('BERATERIN1', { username: 'beraterin1' })).toBe(
				true
			);
		} finally {
			spy.mockRestore();
		}
	});

	it('lets a real display name through', () => {
		expect(
			isLoginOf('Frau M.', {
				username: 'beraterin1',
				matrixUserId: '@beraterin1:oriso.invalid'
			})
		).toBe(false);
	});

	it('is false when nothing is known about the login', () => {
		expect(isLoginOf('beraterin1', {})).toBe(false);
	});
});
