// @vitest-environment oriso-jsdom
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import {
	KEY_BACKUP_ACTIVATION_TIMEOUT_MS,
	initializeChatRecovery,
	sealRecoveryUnderFirstPassword,
	startAuthenticatedChatRecovery
} from './authenticatedChatRecovery';
import {
	getPendingRecoveryKey,
	purgeParkedRecoveryKeys,
	resetPendingRecoveryKeyCacheForTests
} from './pendingRecoveryKeyStore';
const status = vi.hoisted(() => vi.fn());
const setup = vi.hoisted(() => vi.fn());
const enroll = vi.hoisted(() => vi.fn());
const recover = vi.hoisted(() => vi.fn());
const evidence = vi.hoisted(() => vi.fn());
const runtimeStatus = vi.hoisted(() => vi.fn());
const activate = vi.hoisted(() => vi.fn());
vi.mock('./matrixKeyBackupActivation', async (importOriginal) => ({
	...(await importOriginal<typeof import('./matrixKeyBackupActivation')>()),
	ensureKeyBackupActive: activate
}));
vi.mock('./recoveryReminderState', async (importOriginal) => ({
	...(await importOriginal<typeof import('./recoveryReminderState')>()),
	setRecoveryRuntimeStatus: runtimeStatus
}));
vi.mock('./matrixRecoveryAccountData', () => ({
	readRecoveryRoot: (client: any) => client.secretStorage.getKey()
}));
vi.mock('./matrixKeyBackupService', () => ({
	getEncryptionStatus: status,
	setUpRecovery: setup,
	canBootstrapSilently: (s: any) =>
		!s.serverBackupExists && !s.secretStorageReady
}));
vi.mock('./matrixPasswordRecoveryService', () => ({
	enrollPasswordRecovery: enroll,
	recoverWithLoginPassword: recover,
	hasPasswordRecoveryEvidence: evidence
}));
const fresh = {
	serverBackupExists: false,
	secretStorageReady: false,
	keyStorageOutOfSync: false
};
const healthy = {
	serverBackupExists: true,
	secretStorageReady: true,
	keyStorageOutOfSync: false
};
const client = () =>
	({
		clientRunning: true,
		getUserId: () => '@synthetic:test',
		secretStorage: { getKey: vi.fn(async () => null) }
	}) as any;
beforeEach(() => {
	vi.clearAllMocks();
	localStorage.clear();
	resetPendingRecoveryKeyCacheForTests();
	status.mockResolvedValue(fresh);
	setup.mockResolvedValue('synthetic-key');
	recover.mockResolvedValue({ kind: 'not-enrolled' });
	evidence.mockResolvedValue(false);
	activate.mockResolvedValue('active');
});
describe('key backup activation on sign-in (#2710)', () => {
	it('activates an existing backup this device can read but does not use yet', async () => {
		status.mockResolvedValue(healthy);
		const c = client();
		await initializeChatRecovery(c, { mode: 'RECOVERY_KEY' }, null);
		expect(activate).toHaveBeenCalledWith(c);
		expect(setup).not.toHaveBeenCalled();
	});
	it('keeps the reported status when the activation rejects', async () => {
		status.mockResolvedValue(healthy);
		activate.mockRejectedValue(new Error('synthetic'));
		await initializeChatRecovery(client(), { mode: 'RECOVERY_KEY' }, null);
		expect(activate).toHaveBeenCalledOnce();
		expect(runtimeStatus).toHaveBeenLastCalledWith(
			'@synthetic:test',
			'ready'
		);
	});
	it('does not let a stalled activation hold the status at pending', async () => {
		vi.useFakeTimers();
		try {
			status.mockResolvedValue(healthy);
			activate.mockReturnValue(new Promise(() => undefined));
			const run = initializeChatRecovery(
				client(),
				{ mode: 'RECOVERY_KEY' },
				null
			);
			await vi.advanceTimersByTimeAsync(KEY_BACKUP_ACTIVATION_TIMEOUT_MS);
			await expect(run).resolves.toBe('ready');
			expect(runtimeStatus).not.toHaveBeenCalledWith(
				'@synthetic:test',
				'retryable-failure'
			);
		} finally {
			vi.useRealTimers();
		}
	});
	it('leaves a backup this device cannot read to the recovery prompt', async () => {
		status.mockResolvedValue({ ...healthy, keyStorageOutOfSync: true });
		await initializeChatRecovery(client(), { mode: 'RECOVERY_KEY' }, null);
		expect(activate).not.toHaveBeenCalled();
		expect(runtimeStatus).toHaveBeenLastCalledWith(
			'@synthetic:test',
			'needs-recovery-key'
		);
	});
	it('does not activate when the server has no backup', async () => {
		status.mockResolvedValue({ ...healthy, serverBackupExists: false });
		await initializeChatRecovery(client(), { mode: 'RECOVERY_KEY' }, null);
		expect(activate).not.toHaveBeenCalled();
	});
	it('reports nothing more when cancelled during the activation', async () => {
		status.mockResolvedValue(healthy);
		let cancelled = false;
		activate.mockImplementation(async () => {
			cancelled = true;
			return 'enabled';
		});
		await expect(
			initializeChatRecovery(
				client(),
				{ mode: 'RECOVERY_KEY' },
				null,
				() => cancelled
			)
		).resolves.toBeUndefined();
		expect(runtimeStatus).toHaveBeenLastCalledWith(
			'@synthetic:test',
			'pending'
		);
	});
});
describe('authenticated setup coordination', () => {
	it('creates ordinary recovery once and enrolls the exact same key for the immutable password mode', async () => {
		const c = client();
		await initializeChatRecovery(
			c,
			{ mode: 'LOGIN_PASSWORD', revision: 2 },
			'synthetic-password'
		);
		expect(setup).toHaveBeenCalledOnce();
		expect(enroll).toHaveBeenCalledWith(
			c,
			'synthetic-password',
			'synthetic-key',
			2
		);
		expect(getPendingRecoveryKey('@synthetic:test')).toBe('synthetic-key');
		// The password now guards it, so the parked copy goes on logout.
		purgeParkedRecoveryKeys('passwordProtected');
		expect(getPendingRecoveryKey('@synthetic:test')).toBeNull();
	});
	it('bootstraps legacy first-time accounts without migrating them to the password mode', async () => {
		await initializeChatRecovery(
			client(),
			{ mode: 'RECOVERY_KEY' },
			'synthetic-password'
		);
		expect(setup).toHaveBeenCalledOnce();
		expect(enroll).not.toHaveBeenCalled();
		expect(recover).not.toHaveBeenCalled();
		// The only copy of this key: logout must not take it.
		purgeParkedRecoveryKeys('passwordProtected');
		expect(getPendingRecoveryKey('@synthetic:test')).toBe('synthetic-key');
	});
	it('never bootstraps on an interrupted envelope or a wrong password', async () => {
		evidence.mockResolvedValue(true);
		await initializeChatRecovery(client(), { mode: 'RECOVERY_KEY' }, null);
		expect(setup).not.toHaveBeenCalled();
		recover.mockResolvedValue({ kind: 'needs-recovery-key' });
		await initializeChatRecovery(
			client(),
			{ mode: 'LOGIN_PASSWORD', revision: 2 },
			'wrong'
		);
		expect(setup).not.toHaveBeenCalled();
		expect(enroll).not.toHaveBeenCalled();
	});
	it('does not reinterpret an existing root as fresh and does not invent a password after reload', async () => {
		const c = client();
		c.secretStorage.getKey.mockResolvedValue(['root', {}]);
		await initializeChatRecovery(
			c,
			{ mode: 'LOGIN_PASSWORD', revision: 2 },
			null
		);
		expect(setup).not.toHaveBeenCalled();
		expect(enroll).not.toHaveBeenCalled();
	});
	it('serializes two browser tabs and rechecks server state in the lock', async () => {
		let locked = false;
		vi.stubGlobal('navigator', {
			locks: {
				request: vi.fn(async (_name, _options, run) => {
					if (locked) return run(null);
					locked = true;
					try {
						return await run({ name: _name });
					} finally {
						locked = false;
					}
				})
			}
		});
		setup.mockImplementation(async () => {
			status.mockResolvedValue(healthy);
			return 'synthetic-key';
		});
		await Promise.all([
			initializeChatRecovery(client(), { mode: 'RECOVERY_KEY' }, null),
			initializeChatRecovery(client(), { mode: 'RECOVERY_KEY' }, null)
		]);
		expect(setup).toHaveBeenCalledOnce();
	});
	it('stops before setup after cancellation', async () => {
		await initializeChatRecovery(
			client(),
			{ mode: 'LOGIN_PASSWORD', revision: 2 },
			'synthetic-password',
			() => true
		);
		expect(setup).not.toHaveBeenCalled();
		expect(recover).not.toHaveBeenCalled();
	});
	it('announces the commit right before setup and before enrolment, and never once cancelled', async () => {
		const order: string[] = [];
		setup.mockImplementation(async () => {
			order.push('setup');
			return 'synthetic-key';
		});
		enroll.mockImplementation(async () => {
			order.push('enroll');
		});
		await initializeChatRecovery(
			client(),
			{ mode: 'LOGIN_PASSWORD', revision: 2 },
			'synthetic-password',
			() => false,
			() => order.push('commit')
		);
		expect(order).toEqual(['commit', 'setup', 'commit', 'enroll']);

		const onCommit = vi.fn();
		await initializeChatRecovery(
			client(),
			{ mode: 'LOGIN_PASSWORD', revision: 2 },
			'synthetic-password',
			() => true,
			onCommit
		);
		expect(onCommit).not.toHaveBeenCalled();
	});
});

it('keeps reload verification in settings when existing device keys are usable', async () => {
	status.mockResolvedValue({
		...healthy,
		secretStorageReady: false,
		crossSigningReady: true,
		activeBackupVersion: '1'
	});
	await initializeChatRecovery(
		client(),
		{ mode: 'LOGIN_PASSWORD', revision: 2 },
		null
	);
	expect(runtimeStatus).toHaveBeenLastCalledWith(
		'@synthetic:test',
		'device-ready'
	);
	expect(enroll).not.toHaveBeenCalled();
	expect(recover).not.toHaveBeenCalled();
});
it('keeps the recovery action prominent when the local backup key is missing', async () => {
	status.mockResolvedValue({ ...healthy, keyStorageOutOfSync: true });
	await initializeChatRecovery(
		client(),
		{ mode: 'LOGIN_PASSWORD', revision: 2 },
		null
	);
	expect(runtimeStatus).toHaveBeenLastCalledWith(
		'@synthetic:test',
		'needs-recovery-key'
	);
});

it('parks a completed root for its original user even if the view cancels during setup', async () => {
	let cancelled = false;
	let finish: (key: string) => void;
	setup.mockImplementation(
		() =>
			new Promise<string>((resolve) => {
				finish = resolve;
			})
	);
	const run = initializeChatRecovery(
		client(),
		{ mode: 'LOGIN_PASSWORD', revision: 2 },
		'synthetic-password',
		() => cancelled
	);
	await vi.waitFor(() => expect(setup).toHaveBeenCalledOnce());
	cancelled = true;
	finish!('late-synthetic-key');
	await run;
	expect(getPendingRecoveryKey('@synthetic:test')).toBe('late-synthetic-key');
	expect(getPendingRecoveryKey('@other:test')).toBeNull();
	expect(enroll).not.toHaveBeenCalled();
});

afterEach(() => vi.unstubAllGlobals());
it('reports an occupied setup lease as busy without prompting for a key', async () => {
	vi.stubGlobal('navigator', {
		locks: { request: vi.fn(async (_name, _options, run) => run(null)) }
	});
	await initializeChatRecovery(client(), { mode: 'RECOVERY_KEY' }, null);
	expect(runtimeStatus).toHaveBeenLastCalledWith('@synthetic:test', 'busy');
	expect(setup).not.toHaveBeenCalled();
});

it('retries corrected immutable policy on the same client without losing its password', async () => {
	const { stageLoginRecoveryPassword, consumeLoginRecoveryPassword } =
		await import('./loginRecoveryHandoff');
	const c = client();
	const claimed = new WeakSet<object>();
	await stageLoginRecoveryPassword('@synthetic:test', 'synthetic-password');
	expect(() =>
		startAuthenticatedChatRecovery(
			c,
			{
				chatRecoveryMode: 'LOGIN_PASSWORD',
				chatRecoveryPolicyRevision: null
			},
			claimed
		)
	).toThrow('Invalid chat recovery policy');
	expect(claimed.has(c)).toBe(false);
	await startAuthenticatedChatRecovery(
		c,
		{ chatRecoveryMode: 'LOGIN_PASSWORD', chatRecoveryPolicyRevision: 2 },
		claimed
	);
	expect(recover).toHaveBeenCalledWith(c, 'synthetic-password');
	await startAuthenticatedChatRecovery(
		c,
		{ chatRecoveryMode: 'LOGIN_PASSWORD', chatRecoveryPolicyRevision: 2 },
		claimed
	);
	expect(recover).toHaveBeenCalledOnce();
	expect(await consumeLoginRecoveryPassword('@synthetic:test')).toBeNull();
});

describe('LOGIN_PASSWORD recovery on a later sign-in', () => {
	/**
	 * An admin-provisioned counsellor finishes the setup gate without a password in hand (#1481),
	 * so recovery is set up silently and the key waits on that device. Its next password sign-in
	 * there must seal it — otherwise no other device can ever restore history.
	 */
	it('seals the key waiting on this device at the next password sign-in', async () => {
		const { savePendingRecoveryKey } = await import(
			'./pendingRecoveryKeyStore'
		);
		const c = client();
		c.secretStorage.getKey.mockResolvedValue(['root', {}]);
		status.mockResolvedValue(healthy);
		savePendingRecoveryKey('@synthetic:test', 'waiting-key');

		await initializeChatRecovery(
			c,
			{ mode: 'LOGIN_PASSWORD', revision: 9 },
			'own-password'
		);

		expect(setup).not.toHaveBeenCalled();
		expect(enroll).toHaveBeenCalledWith(
			c,
			'own-password',
			'waiting-key',
			9
		);
		expect(runtimeStatus).toHaveBeenLastCalledWith(
			'@synthetic:test',
			'ready'
		);
	});

	it('asks for the recovery key on a device without it, instead of creating a second identity', async () => {
		const c = client();
		c.secretStorage.getKey.mockResolvedValue(['root', {}]);
		status.mockResolvedValue(healthy);

		await initializeChatRecovery(
			c,
			{ mode: 'LOGIN_PASSWORD', revision: 9 },
			'own-password'
		);

		expect(setup).not.toHaveBeenCalled();
		expect(enroll).not.toHaveBeenCalled();
		expect(runtimeStatus).toHaveBeenLastCalledWith(
			'@synthetic:test',
			'needs-recovery-key'
		);
	});

	it('reports a device that holds the keys but no password as ready for now, not as broken', async () => {
		const c = client();
		c.secretStorage.getKey.mockResolvedValue(['root', {}]);
		status.mockResolvedValue(healthy);

		await initializeChatRecovery(
			c,
			{ mode: 'LOGIN_PASSWORD', revision: 9 },
			null
		);

		expect(enroll).not.toHaveBeenCalled();
		expect(runtimeStatus).toHaveBeenLastCalledWith(
			'@synthetic:test',
			'device-ready'
		);
	});

	it('does not seal under a password the restore just rejected', async () => {
		const { savePendingRecoveryKey } = await import(
			'./pendingRecoveryKeyStore'
		);
		recover.mockResolvedValue({ kind: 'needs-recovery-key' });
		savePendingRecoveryKey('@synthetic:test', 'waiting-key');

		await initializeChatRecovery(
			client(),
			{ mode: 'LOGIN_PASSWORD', revision: 9 },
			'rejected-password'
		);

		expect(enroll).not.toHaveBeenCalled();
		expect(setup).not.toHaveBeenCalled();
	});
});

describe('automatic recovery runs with token refresh held (#1504)', () => {
	/**
	 * Recovery after sign-in imports keys or bootstraps a new identity. A
	 * token refresh in that window would replace the client under it, so it
	 * runs inside the same hold as the settings actions.
	 */
	it('runs the recovery inside the hold it is given', async () => {
		const order: string[] = [];
		const hold = vi.fn(async <T>(operation: () => Promise<T>) => {
			order.push('hold');
			const result = await operation();
			order.push('release');
			return result;
		});
		setup.mockImplementation(async () => {
			order.push('setup');
			return 'synthetic-key';
		});

		await startAuthenticatedChatRecovery(
			client(),
			{ chatRecoveryMode: 'RECOVERY_KEY' },
			new WeakSet(),
			() => false,
			hold
		);

		expect(order).toEqual(['hold', 'setup', 'release']);
	});

	it('claims the client before waiting, so a second sync does not start it twice', async () => {
		const c = client();
		const claimed = new WeakSet<object>();
		let releaseHold: (() => void) | undefined;
		const hold = <T>(operation: () => Promise<T>) =>
			new Promise<void>((resolve) => (releaseHold = resolve)).then(
				operation
			);

		const first = startAuthenticatedChatRecovery(
			c,
			{ chatRecoveryMode: 'RECOVERY_KEY' },
			claimed,
			() => false,
			hold
		);
		const second = startAuthenticatedChatRecovery(
			c,
			{ chatRecoveryMode: 'RECOVERY_KEY' },
			claimed,
			() => false,
			hold
		);
		releaseHold?.();
		await first;

		expect(second).toBeUndefined();
		expect(setup).toHaveBeenCalledOnce();
	});

	it('skips a client that a refresh replaced while it waited', async () => {
		const c = client();
		const hold = async <T>(operation: () => Promise<T>) => {
			c.clientRunning = false; // the in-flight refresh replaced it
			return operation();
		};

		await startAuthenticatedChatRecovery(
			c,
			{ chatRecoveryMode: 'RECOVERY_KEY' },
			new WeakSet(),
			() => false,
			hold
		);

		expect(setup).not.toHaveBeenCalled();
		expect(status).not.toHaveBeenCalled();
	});
});

describe('no password in hand on a device without the backup key (#1741)', () => {
	it('asks an account with password recovery to sign in again, not for a recovery key', async () => {
		status.mockResolvedValue({ ...healthy, keyStorageOutOfSync: true });
		evidence.mockResolvedValue(true);
		await initializeChatRecovery(
			client(),
			{ mode: 'LOGIN_PASSWORD', revision: 2 },
			null
		);
		expect(runtimeStatus).toHaveBeenLastCalledWith(
			'@synthetic:test',
			'needs-sign-in'
		);
	});

	it('hands the password back when the unlock did not finish, so the next load can retry', async () => {
		const { stageLoginRecoveryPassword, consumeLoginRecoveryPassword } =
			await import('./loginRecoveryHandoff');
		await stageLoginRecoveryPassword(
			'@synthetic:test',
			'synthetic-password'
		);
		recover.mockResolvedValue({ kind: 'retryable-failure' });
		await startAuthenticatedChatRecovery(
			client(),
			{
				chatRecoveryMode: 'LOGIN_PASSWORD',
				chatRecoveryPolicyRevision: 2
			},
			new WeakSet()
		);
		expect(await consumeLoginRecoveryPassword('@synthetic:test')).toBe(
			'synthetic-password'
		);
	});

	it('hands the password back when another tab holds the setup lease', async () => {
		const { stageLoginRecoveryPassword, consumeLoginRecoveryPassword } =
			await import('./loginRecoveryHandoff');
		vi.stubGlobal('navigator', {
			locks: { request: vi.fn(async (_name, _options, run) => run(null)) }
		});
		recover.mockResolvedValue({ kind: 'not-enrolled' });
		await stageLoginRecoveryPassword(
			'@synthetic:test',
			'synthetic-password'
		);
		await startAuthenticatedChatRecovery(
			client(),
			{
				chatRecoveryMode: 'LOGIN_PASSWORD',
				chatRecoveryPolicyRevision: 2
			},
			new WeakSet()
		);
		expect(runtimeStatus).toHaveBeenLastCalledWith(
			'@synthetic:test',
			'busy'
		);
		expect(await consumeLoginRecoveryPassword('@synthetic:test')).toBe(
			'synthetic-password'
		);
	});

	it('never hands the password back after the run was cancelled, for example by a logout', async () => {
		const { stageLoginRecoveryPassword, consumeLoginRecoveryPassword } =
			await import('./loginRecoveryHandoff');
		await stageLoginRecoveryPassword(
			'@synthetic:test',
			'synthetic-password'
		);
		let cancelled = false;
		recover.mockImplementation(async () => {
			cancelled = true;
			return { kind: 'retryable-failure' };
		});
		await startAuthenticatedChatRecovery(
			client(),
			{
				chatRecoveryMode: 'LOGIN_PASSWORD',
				chatRecoveryPolicyRevision: 2
			},
			new WeakSet(),
			() => cancelled
		);
		expect(
			await consumeLoginRecoveryPassword('@synthetic:test')
		).toBeNull();
	});

	it('does not keep the password once the unlock has worked or was rejected', async () => {
		const { stageLoginRecoveryPassword, consumeLoginRecoveryPassword } =
			await import('./loginRecoveryHandoff');
		for (const kind of ['ready', 'needs-recovery-key']) {
			await stageLoginRecoveryPassword(
				'@synthetic:test',
				'synthetic-password'
			);
			recover.mockResolvedValue({ kind });
			await startAuthenticatedChatRecovery(
				client(),
				{
					chatRecoveryMode: 'LOGIN_PASSWORD',
					chatRecoveryPolicyRevision: 2
				},
				new WeakSet()
			);
			expect(
				await consumeLoginRecoveryPassword('@synthetic:test')
			).toBeNull();
		}
	});
});

/**
 * The account-setup gate's password step (#1917): the counsellor has just set
 * their OWN password for the first time. Recovery is set up and sealed under
 * it right there, so a second factor still owed afterwards changes nothing for
 * encryption. Nothing may ever be sealed under the administrator's password,
 * and nothing here may hold the password change or the logout up.
 */
describe('sealing recovery under the first own password', () => {
	const policy = { mode: 'LOGIN_PASSWORD', revision: 2 } as const;

	it('sets recovery up and seals the key under the new password', async () => {
		const c = client();
		const hold = vi.fn((operation: () => Promise<unknown>) => operation());

		const outcome = await sealRecoveryUnderFirstPassword(
			c,
			policy,
			'new-synthetic',
			hold as any
		);

		expect(outcome).toBe('ready');
		expect(hold).toHaveBeenCalledOnce();
		expect(setup).toHaveBeenCalledOnce();
		expect(enroll).toHaveBeenCalledOnce();
		expect(enroll).toHaveBeenCalledWith(
			c,
			'new-synthetic',
			'synthetic-key',
			2
		);
		expect(runtimeStatus).toHaveBeenLastCalledWith(
			'@synthetic:test',
			'ready'
		);
	});

	it('seals nothing outside the login-password mode', async () => {
		const outcome = await sealRecoveryUnderFirstPassword(
			client(),
			{ mode: 'RECOVERY_KEY' },
			'new-synthetic'
		);

		expect(outcome).toBeUndefined();
		expect(recover).not.toHaveBeenCalled();
		expect(setup).not.toHaveBeenCalled();
		expect(enroll).not.toHaveBeenCalled();
		expect(runtimeStatus).not.toHaveBeenCalled();
	});

	it('resolves with a retryable status when sealing fails', async () => {
		enroll.mockRejectedValue(new Error('homeserver unreachable'));

		await expect(
			sealRecoveryUnderFirstPassword(client(), policy, 'new-synthetic')
		).resolves.toBe('retryable-failure');
		expect(runtimeStatus).toHaveBeenLastCalledWith(
			'@synthetic:test',
			'retryable-failure'
		);
	});

	it('resolves with a retryable status when even the token hold fails', async () => {
		await expect(
			sealRecoveryUnderFirstPassword(
				client(),
				policy,
				'new-synthetic',
				async () => {
					throw new Error('refresh failed');
				}
			)
		).resolves.toBe('retryable-failure');
		expect(runtimeStatus).toHaveBeenLastCalledWith(
			'@synthetic:test',
			'retryable-failure'
		);
	});

	it('stops a run that has not committed yet at its deadline: no root, no parked key', async () => {
		vi.useFakeTimers();
		try {
			let releaseEvidence!: (value: boolean) => void;
			evidence.mockReturnValue(
				new Promise<boolean>((resolve) => {
					releaseEvidence = resolve;
				})
			);

			const outcome = sealRecoveryUnderFirstPassword(
				client(),
				policy,
				'new-synthetic',
				undefined,
				1000
			);
			await vi.advanceTimersByTimeAsync(1000);

			await expect(outcome).resolves.toBe('retryable-failure');
			expect(runtimeStatus).toHaveBeenLastCalledWith(
				'@synthetic:test',
				'retryable-failure'
			);
			const reportsAtDeadline = runtimeStatus.mock.calls.length;

			// The gate logs out now; the late run must not commit anything after it.
			releaseEvidence(false);
			await vi.runAllTimersAsync();

			expect(setup).not.toHaveBeenCalled();
			expect(enroll).not.toHaveBeenCalled();
			expect(getPendingRecoveryKey('@synthetic:test')).toBeNull();
			expect(runtimeStatus).toHaveBeenCalledTimes(reportsAtDeadline);
		} finally {
			vi.useRealTimers();
		}
	});

	it('keeps waiting past its deadline once setup has committed, until the key is sealed under the new password', async () => {
		vi.useFakeTimers();
		try {
			let finishSetup!: (key: string) => void;
			setup.mockReturnValue(
				new Promise<string>((resolve) => {
					finishSetup = resolve;
				})
			);
			let finishEnroll!: () => void;
			enroll.mockReturnValue(
				new Promise<void>((resolve) => {
					finishEnroll = resolve;
				})
			);
			const c = client();
			let settled = false;

			const outcome = sealRecoveryUnderFirstPassword(
				c,
				policy,
				'new-synthetic',
				undefined,
				1000
			).finally(() => {
				settled = true;
			});
			await vi.advanceTimersByTimeAsync(1000);
			expect(setup).toHaveBeenCalledOnce();
			expect(settled).toBe(false);

			finishSetup('synthetic-key');
			await vi.advanceTimersByTimeAsync(0);
			expect(enroll).toHaveBeenCalledWith(
				c,
				'new-synthetic',
				'synthetic-key',
				2
			);
			expect(settled).toBe(false);

			finishEnroll();
			await expect(outcome).resolves.toBe('ready');
			expect(runtimeStatus).toHaveBeenLastCalledWith(
				'@synthetic:test',
				'ready'
			);
		} finally {
			vi.useRealTimers();
		}
	});
	it('also waits past its deadline for an envelope write already under way for a parked key', async () => {
		const { savePendingRecoveryKey } = await import(
			'./pendingRecoveryKeyStore'
		);
		vi.useFakeTimers();
		try {
			const c = client();
			c.secretStorage.getKey.mockResolvedValue(['root', {}]);
			status.mockResolvedValue(healthy);
			savePendingRecoveryKey('@synthetic:test', 'waiting-key');
			let finishEnroll!: () => void;
			enroll.mockReturnValue(
				new Promise<void>((resolve) => {
					finishEnroll = resolve;
				})
			);
			let settled = false;

			const outcome = sealRecoveryUnderFirstPassword(
				c,
				policy,
				'new-synthetic',
				undefined,
				1000
			).finally(() => {
				settled = true;
			});
			await vi.advanceTimersByTimeAsync(1000);
			expect(setup).not.toHaveBeenCalled();
			expect(enroll).toHaveBeenCalledWith(
				c,
				'new-synthetic',
				'waiting-key',
				2
			);
			expect(settled).toBe(false);

			finishEnroll();
			await expect(outcome).resolves.toBe('ready');
		} finally {
			vi.useRealTimers();
		}
	});
});
