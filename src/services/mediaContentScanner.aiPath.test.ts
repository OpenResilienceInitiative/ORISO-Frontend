/**
 * #2976: the AI image check path. In a room whose Träger switched the check
 * on, the recipient's client fetches pictures through the second scanner
 * (ClamAV + AI). A refusal is explained by the verdict endpoint; everything
 * that is not a judgement keeps the picture withheld.
 */
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import {
	encryptMatrixAttachment,
	type MatrixEncryptedFile
} from '../utils/matrixEncryptedAttachment';

const VIRUS_BASE = 'https://app.example.org/_matrix/media_proxy/unstable';
const AI_BASE =
	'https://app.example.org/_media_ai/_matrix/media_proxy/unstable';
const VERDICT_BASE = 'https://app.example.org/_media_ai/verdict';

const getMediaScannerUrl = vi.fn<() => string>();
const getMediaScannerAiUrl = vi.fn<() => string>();
const getMediaScannerAiVerdictUrl = vi.fn<() => string>();
const matrixClient = {
	getAccessToken: vi.fn<() => string | null>(),
	getHomeserverUrl: vi.fn<() => string>()
};

vi.mock('./matrixClientRegistry', () => ({
	getMatrixClientService: () => ({ getClient: () => matrixClient })
}));

vi.mock('../resources/scripts/runtimeConfig', () => ({
	getMediaScannerUrl: () => getMediaScannerUrl(),
	getMediaScannerAiUrl: () => getMediaScannerAiUrl(),
	getMediaScannerAiVerdictUrl: () => getMediaScannerAiVerdictUrl(),
	isMediaImageCheckConfigured: () => false
}));

vi.mock('@matrix-org/matrix-sdk-crypto-wasm', () => {
	class Curve25519PublicKey {
		constructor(public readonly key: string) {}
	}
	class PkEncryption {
		private constructor(private readonly publicKey: Curve25519PublicKey) {}
		static fromKey(publicKey: Curve25519PublicKey) {
			return new PkEncryption(publicKey);
		}
		encryptString(message: string) {
			return {
				toBase64: () => ({
					ciphertext: btoa(message),
					mac: 'mac',
					ephemeralKey: `ephemeral-for-${this.publicKey.key}`
				})
			};
		}
	}
	return {
		Curve25519PublicKey,
		PkEncryption,
		initAsync: async () => undefined
	};
});

const MXC = 'mxc://oriso.example/abc123';
const plaintext = new Uint8Array([7, 8, 9]);

const approvedAttachment = async () => {
	const { encryptedBlob, file } = await encryptMatrixAttachment(
		new File([plaintext], 'photo.png')
	);
	return {
		file: { ...file, url: MXC } as MatrixEncryptedFile,
		ciphertext: await encryptedBlob.arrayBuffer()
	};
};

const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { 'Content-Type': 'application/json' }
	});

const publicKey = (key: string) => json({ public_key: key });
const notClean = () =>
	json({ reason: 'MCS_MEDIA_NOT_CLEAN', info: '***' }, 403);

let fetchMock: ReturnType<typeof vi.fn>;
const importModule = async () => import('./mediaContentScanner');

/** Answers per URL, so the order of requests does not matter. */
const route = (answers: Record<string, () => Response | Promise<Response>>) => {
	fetchMock.mockImplementation(async (url: string) => {
		const answer = answers[url];
		if (!answer) {
			throw new Error(`unexpected request ${url}`);
		}
		return answer();
	});
};

beforeEach(() => {
	vi.resetModules();
	getMediaScannerUrl.mockReturnValue(VIRUS_BASE);
	getMediaScannerAiUrl.mockReturnValue(AI_BASE);
	getMediaScannerAiVerdictUrl.mockReturnValue(VERDICT_BASE);
	matrixClient.getHomeserverUrl.mockReturnValue('https://app.example.org');
	matrixClient.getAccessToken.mockReturnValue('synthetic-matrix-token');
	fetchMock = vi.fn();
	vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.clearAllMocks();
});

describe('downloadAiScannedEncryptedMedia (#2976)', () => {
	it('fetches through the AI path with the AI scanner key and releases a clean picture', async () => {
		const { file, ciphertext } = await approvedAttachment();
		route({
			[`${AI_BASE}/public_key`]: () => publicKey('ai-key'),
			[`${AI_BASE}/download_encrypted`]: () =>
				new Response(ciphertext, { status: 200 })
		});
		const { downloadAiScannedEncryptedMedia } = await importModule();

		const outcome = await downloadAiScannedEncryptedMedia(file);

		expect(outcome.state).toBe('safe');
		expect(
			outcome.state === 'safe' && new Uint8Array(outcome.data)
		).toEqual(plaintext);
		const [, request] = fetchMock.mock.calls.find(
			([url]) => url === `${AI_BASE}/download_encrypted`
		)!;
		expect(request.headers).toMatchObject({
			Authorization: 'Bearer synthetic-matrix-token'
		});
		// Sealed to the AI scanner's own key, not the virus scanner's.
		expect(JSON.parse(request.body).encrypted_body.ephemeral).toBe(
			'ephemeral-for-ai-key'
		);
		// The virus-only path is never asked.
		expect(
			fetchMock.mock.calls.some(([url]) =>
				String(url).startsWith(VIRUS_BASE)
			)
		).toBe(false);
	});

	it('sends nothing when the picture is no longer wanted once the key arrives', async () => {
		const { file } = await approvedAttachment();
		let answerKey: (response: Response) => void = () => {};
		route({
			[`${AI_BASE}/public_key`]: () =>
				new Promise<Response>((resolve) => {
					answerKey = resolve;
				}),
			[`${AI_BASE}/download_encrypted`]: notClean
		});
		const { downloadAiScannedEncryptedMedia } = await importModule();
		const view = new AbortController();

		const outcome = downloadAiScannedEncryptedMedia(file, view.signal);
		view.abort();
		answerKey(publicKey('ai-key'));

		expect(await outcome).toMatchObject({ state: 'unreachable' });
		// Let the request go as far as it would.
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
			`${AI_BASE}/public_key`
		]);
	});

	it('is unreachable, not checking forever, when the scanner stalls', async () => {
		const { file } = await approvedAttachment();
		let asked: () => void = () => {};
		const downloadAsked = new Promise<void>((resolve) => {
			asked = resolve;
		});
		route({
			[`${AI_BASE}/public_key`]: () => publicKey('ai-key'),
			[`${AI_BASE}/download_encrypted`]: () => {
				asked();
				return new Promise<Response>(() => {});
			}
		});
		const { downloadAiScannedEncryptedMedia } = await importModule();
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		try {
			const outcome = downloadAiScannedEncryptedMedia(file);
			await downloadAsked;
			await vi.advanceTimersByTimeAsync(130_000);
			expect(await outcome).toMatchObject({ state: 'unreachable' });
		} finally {
			vi.useRealTimers();
		}
	});

	it('fails closed as unreachable when the AI path is not deployed', async () => {
		getMediaScannerAiUrl.mockReturnValue('');
		const { file } = await approvedAttachment();
		const { downloadAiScannedEncryptedMedia } = await importModule();

		const outcome = await downloadAiScannedEncryptedMedia(file);

		expect(outcome).toMatchObject({ state: 'unreachable' });
		// Never quietly falls back to the virus-only path.
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it.each([
		['unsafe', 'notSafe'],
		['virus', 'notSafe'],
		['uncertain', 'uncertain'],
		['unavailable', 'unreachable']
	])('asks the verdict after a refusal: %s → %s', async (verdict, state) => {
		const { file } = await approvedAttachment();
		route({
			[`${AI_BASE}/public_key`]: () => publicKey('ai-key'),
			[`${AI_BASE}/download_encrypted`]: notClean,
			[`${VERDICT_BASE}/oriso.example/abc123`]: () => json({ verdict })
		});
		const { downloadAiScannedEncryptedMedia } = await importModule();

		const outcome = await downloadAiScannedEncryptedMedia(file);

		expect(outcome.state).toBe(state);
		if (outcome.state === 'notSafe') {
			expect(outcome.retryable).toBe(false);
		}
		const [, request] = fetchMock.mock.calls.find(([url]) =>
			String(url).startsWith(VERDICT_BASE)
		)!;
		expect(request).toMatchObject({
			redirect: 'error',
			headers: { Authorization: 'Bearer synthetic-matrix-token' }
		});
	});

	it.each([
		['404 unknown', () => new Response(null, { status: 404 })],
		['500', () => new Response(null, { status: 500 })],
		['network', () => Promise.reject(new TypeError('offline'))],
		['unreadable', () => new Response('<html>', { status: 200 })],
		['contradicting "clean"', () => json({ verdict: 'clean' })]
	])(
		'counts a refused picture as not safe when the verdict is %s, but lets it be tried again',
		async (_, answer) => {
			const { file } = await approvedAttachment();
			route({
				[`${AI_BASE}/public_key`]: () => publicKey('ai-key'),
				[`${AI_BASE}/download_encrypted`]: notClean,
				[`${VERDICT_BASE}/oriso.example/abc123`]: answer
			});
			const { downloadAiScannedEncryptedMedia } = await importModule();

			const outcome = await downloadAiScannedEncryptedMedia(file);

			expect(outcome).toMatchObject({
				state: 'notSafe',
				retryable: true
			});
		}
	);

	it.each([
		['request', () => new Promise<Response>(() => {})],
		[
			'body',
			async () =>
				({
					ok: true,
					json: () => new Promise(() => {})
				}) as Response
		]
	])(
		'stops waiting when the %s of the verdict stalls, and lets it be tried again',
		async (_, stall) => {
			const { file } = await approvedAttachment();
			// Like the browser: aborting rejects whatever is still open.
			const untilAborted = <T>(
				signal: AbortSignal,
				open: Promise<T>
			): Promise<T> =>
				Promise.race([
					open,
					new Promise<T>((_resolve, reject) => {
						signal.addEventListener('abort', () =>
							reject(new DOMException('aborted', 'AbortError'))
						);
					})
				]);
			let asked: () => void = () => {};
			const verdictAsked = new Promise<void>((resolve) => {
				asked = resolve;
			});
			route({
				[`${AI_BASE}/public_key`]: () => publicKey('ai-key'),
				[`${AI_BASE}/download_encrypted`]: notClean
			});
			const others = fetchMock.getMockImplementation()!;
			fetchMock.mockImplementation(
				async (url: string, init: RequestInit) => {
					if (!url.startsWith(VERDICT_BASE)) return others(url, init);
					asked();
					const { signal } = init;
					const response = await untilAborted(signal!, stall());
					return {
						ok: response.ok,
						json: () => untilAborted(signal!, response.json())
					};
				}
			);
			const { downloadAiScannedEncryptedMedia } = await importModule();
			vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
			try {
				const outcome = downloadAiScannedEncryptedMedia(file);
				await verdictAsked;
				await vi.advanceTimersByTimeAsync(15_000);

				expect(await outcome).toMatchObject({
					state: 'notSafe',
					retryable: true
				});
			} finally {
				vi.useRealTimers();
			}
		}
	);

	it('counts a refusal as not safe when no verdict endpoint is deployed', async () => {
		getMediaScannerAiVerdictUrl.mockReturnValue('');
		const { file } = await approvedAttachment();
		route({
			[`${AI_BASE}/public_key`]: () => publicKey('ai-key'),
			[`${AI_BASE}/download_encrypted`]: notClean
		});
		const { downloadAiScannedEncryptedMedia } = await importModule();

		expect(await downloadAiScannedEncryptedMedia(file)).toMatchObject({
			state: 'notSafe',
			retryable: true
		});
	});

	it('does not ask the verdict for a forbidden file type', async () => {
		const { file } = await approvedAttachment();
		route({
			[`${AI_BASE}/public_key`]: () => publicKey('ai-key'),
			[`${AI_BASE}/download_encrypted`]: () =>
				json({ reason: 'MCS_MIME_TYPE_FORBIDDEN' }, 403)
		});
		const { downloadAiScannedEncryptedMedia } = await importModule();

		expect(await downloadAiScannedEncryptedMedia(file)).toMatchObject({
			state: 'notSafe',
			retryable: false
		});
		expect(
			fetchMock.mock.calls.some(([url]) =>
				String(url).startsWith(VERDICT_BASE)
			)
		).toBe(false);
	});

	it.each([
		['a 502', () => new Response(null, { status: 502 })],
		['a network error', () => Promise.reject(new TypeError('offline'))]
	])('reports %s on the AI path as unreachable', async (_, answer) => {
		const { file } = await approvedAttachment();
		route({
			[`${AI_BASE}/public_key`]: () => publicKey('ai-key'),
			[`${AI_BASE}/download_encrypted`]: answer
		});
		const { downloadAiScannedEncryptedMedia } = await importModule();

		expect(await downloadAiScannedEncryptedMedia(file)).toMatchObject({
			state: 'unreachable'
		});
	});

	it('does not send the Matrix token to a verdict endpoint on another origin', async () => {
		getMediaScannerAiVerdictUrl.mockReturnValue(
			'https://elsewhere.example.net/verdict'
		);
		const { file } = await approvedAttachment();
		route({
			[`${AI_BASE}/public_key`]: () => publicKey('ai-key'),
			[`${AI_BASE}/download_encrypted`]: notClean
		});
		const { downloadAiScannedEncryptedMedia } = await importModule();

		expect(await downloadAiScannedEncryptedMedia(file)).toMatchObject({
			state: 'notSafe',
			retryable: true
		});
		expect(
			fetchMock.mock.calls.some(([url]) =>
				String(url).includes('elsewhere')
			)
		).toBe(false);
	});
});

describe('downloadOwnRiskEncryptedMedia (#2976)', () => {
	it('fetches the same picture through the virus-only path', async () => {
		const { file, ciphertext } = await approvedAttachment();
		route({
			[`${VIRUS_BASE}/public_key`]: () => publicKey('virus-key'),
			[`${VIRUS_BASE}/download_encrypted`]: () =>
				new Response(ciphertext, { status: 200 })
		});
		const { downloadOwnRiskEncryptedMedia, isOwnRiskDownloadAvailable } =
			await importModule();

		expect(isOwnRiskDownloadAvailable()).toBe(true);
		const outcome = await downloadOwnRiskEncryptedMedia(file);

		expect(outcome.verdict).toBe('safe');
		expect(
			fetchMock.mock.calls.some(([url]) =>
				String(url).startsWith(AI_BASE)
			)
		).toBe(false);
	});

	it('is not offered where no virus-only scanner is deployed', async () => {
		getMediaScannerUrl.mockReturnValue('');
		const { isOwnRiskDownloadAvailable } = await importModule();

		expect(isOwnRiskDownloadAvailable()).toBe(false);
	});
});
