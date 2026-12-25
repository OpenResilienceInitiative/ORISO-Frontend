import { expect, it } from 'vite-plus/test';
import { getChatRecoveryPolicy } from './chatRecoveryPolicy';
it('keeps legacy accounts on key recovery', () => {
	expect(getChatRecoveryPolicy({})).toEqual({ mode: 'RECOVERY_KEY' });
});
it('requires a valid immutable enrollment snapshot', () => {
	expect(
		getChatRecoveryPolicy({
			chatRecoveryMode: 'LOGIN_PASSWORD',
			chatRecoveryPolicyRevision: 2
		})
	).toEqual({ mode: 'LOGIN_PASSWORD', revision: 2 });
	expect(() =>
		getChatRecoveryPolicy({ chatRecoveryMode: 'LOGIN_PASSWORD' })
	).toThrow();
	expect(() =>
		getChatRecoveryPolicy({ chatRecoveryMode: 'unknown' })
	).toThrow();
});
