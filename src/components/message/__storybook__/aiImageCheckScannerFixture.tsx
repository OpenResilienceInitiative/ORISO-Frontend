import * as React from 'react';
import {
	getMatrixClientService,
	setMatrixClientServiceRef
} from '../../../services/matrixClientRegistry';
import { resetMediaContentScannerSession } from '../../../services/mediaContentScanner';
import {
	encryptMatrixAttachment,
	type MatrixEncryptedFile
} from '../../../utils/matrixEncryptedAttachment';
import {
	forgetOwnUploadPreviews,
	rememberOwnUploadPreview
} from '../../../utils/ownUploadPreviews';
import { endpoints } from '../../../resources/scripts/endpoints';
import type { MediaAiPictureConsent } from '../../../api/apiMediaAiPictureConsent';
import type { MediaAiSenderConsent } from '../../../api/apiMediaAiSenderConsents';
import { forgetSenderAiConsents } from '../../../services/mediaAiSenderConsent';
import type { ChatAttachment, ChatFile } from '../chatAttachmentTypes';

/**
 * #2976: a stand-in for both scanner paths and the verdict endpoint, so a
 * story runs the real `MessageAttachment` and the real scanner client
 * (sealing the file keys, decrypting the released bytes) and only the
 * answers over the wire are invented. Nothing leaves the browser.
 *
 * - `checking`: the AI path never answers (the scan keeps running).
 * - `safe`: the AI path releases the picture.
 * - `unsafe` / `uncertain` / `unavailable`: the AI path refuses it and the
 *   verdict endpoint names why.
 * - `verdictUnknown`: refused, and the verdict endpoint does not know it.
 * - `down`: the AI path answers 502.
 * - `notDeployed`: no AI path configured although the switch is on.
 *
 * The virus-only path always releases the file (the own-risk download, and
 * a picture whose sender did not allow the AI check).
 */
export type AiScannerScenario =
	| 'checking'
	| 'safe'
	| 'unsafe'
	| 'uncertain'
	| 'unavailable'
	| 'verdictUnknown'
	| 'down'
	| 'notDeployed';

declare global {
	interface Window {
		/** Injected at container start; see runtimeConfig.ts. */
		__ORISO_RUNTIME_CONFIG__?: Record<string, string | undefined>;
	}
}

const STORY_PREFIX = '/__storybook_media_scanner';
const MXC = 'mxc://storybook.invalid/ai-image-check-demo';

const demoSvg =
	'<svg xmlns="http://www.w3.org/2000/svg" width="480" height="480" viewBox="0 0 480 480"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b9d7ea"/><stop offset="1" stop-color="#f3e3c3"/></linearGradient></defs><rect width="480" height="480" fill="url(#g)"/><circle cx="380" cy="110" r="44" fill="#f6c453"/><path d="M0 380 L120 250 L220 340 L320 260 L480 390 L480 480 L0 480 Z" fill="#6f8f6a"/></svg>';

export const AI_CHECK_DEMO_FILE: ChatFile = {
	id: 'ai-image-check-demo',
	name: 'ausblick.png',
	type: 'image/png'
};

/** The demo landscape as a real PNG, drawn once in the browser. */
const demoPng = async (): Promise<Blob> => {
	const svg = new Blob([demoSvg], { type: 'image/svg+xml' });
	const url = URL.createObjectURL(svg);
	try {
		const image = new Image();
		image.src = url;
		await image.decode();
		const canvas = document.createElement('canvas');
		canvas.width = 480;
		canvas.height = 480;
		canvas.getContext('2d')?.drawImage(image, 0, 0);
		return await new Promise<Blob>((resolve, reject) =>
			canvas.toBlob(
				(blob) => (blob ? resolve(blob) : reject(new Error('no png'))),
				'image/png'
			)
		);
	} finally {
		URL.revokeObjectURL(url);
	}
};

const randomCurve25519PublicKey = () => {
	const bytes = crypto.getRandomValues(new Uint8Array(32));
	return btoa(String.fromCharCode(...bytes)).replace(/=+$/, '');
};

/** What the scanner stand-in answers as JSON. */
type ScannerJson =
	| { public_key: string }
	| { reason: 'MCS_MEDIA_NOT_CLEAN' }
	| { verdict: string }
	| MediaAiPictureConsent
	| MediaAiSenderConsent[];

const json = (body: ScannerJson, status = 200) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { 'Content-Type': 'application/json' }
	});

const VERDICTS: Partial<Record<AiScannerScenario, string>> = {
	unsafe: 'unsafe',
	uncertain: 'uncertain',
	unavailable: 'unavailable'
};

interface Encrypted {
	file: MatrixEncryptedFile;
	ciphertext: ArrayBuffer;
	blob: Blob;
}

const install = (
	scenario: AiScannerScenario,
	encrypted: Encrypted,
	consentOf: string | undefined
) => {
	const origin = window.location.origin;
	const virusBase = `${origin}${STORY_PREFIX}/_matrix/media_proxy/unstable`;
	const aiBase = `${origin}${STORY_PREFIX}/_media_ai/_matrix/media_proxy/unstable`;
	const verdictBase = `${origin}${STORY_PREFIX}/_media_ai/verdict`;

	// runtimeConfig.ts reads this plain string map from window on each call.
	const previousConfig = window.__ORISO_RUNTIME_CONFIG__;
	window.__ORISO_RUNTIME_CONFIG__ = {
		...previousConfig,
		VITE_MEDIA_SCANNER_URL: virusBase,
		VITE_MEDIA_SCANNER_AI_URL: scenario === 'notDeployed' ? '' : aiBase,
		VITE_MEDIA_SCANNER_AI_VERDICT_URL: verdictBase
	};

	const previousService = getMatrixClientService();
	// Only the scanner reads token and homeserver. Everything else a message
	// row may ask the client (listeners, rooms) answers "nothing".
	const known = {
		getAccessToken: () => 'storybook-matrix-token',
		getHomeserverUrl: () => origin
	};
	const nothing = () => undefined;
	const client = new Proxy(known, {
		get: (target, key) =>
			key === 'getAccessToken' || key === 'getHomeserverUrl'
				? target[key]
				: key === 'then'
					? undefined
					: nothing
	});
	// SAFETY: a stand-in for the registry's service; message rows and the
	// scanner only call getClient() on it, and the client answers above.
	setMatrixClientServiceRef({ getClient: () => client } as never);
	resetMediaContentScannerSession();
	forgetSenderAiConsents();

	const publicKey = randomCurve25519PublicKey();
	const originalFetch = globalThis.fetch;
	globalThis.fetch = async (input, init) => {
		const url = input instanceof Request ? input.url : String(input);
		if (url.startsWith(`${endpoints.mediaAiSenderConsents}?`)) {
			return json(
				consentOf
					? [
							{
								matrixUserId: consentOf,
								consentedAt: '2026-01-01T00:00:00Z'
							}
						]
					: []
			);
		}
		if (url.startsWith(`${endpoints.mediaAiPictureConsent}?`)) {
			return json({ covered: Boolean(consentOf) });
		}
		if (!url.startsWith(`${origin}${STORY_PREFIX}`)) {
			return originalFetch(input, init);
		}
		if (url.endsWith('/public_key')) {
			return json({ public_key: publicKey });
		}
		if (url === `${virusBase}/download_encrypted`) {
			return new Response(encrypted.ciphertext.slice(0), { status: 200 });
		}
		if (url === `${aiBase}/download_encrypted`) {
			switch (scenario) {
				case 'checking':
					return new Promise<Response>(() => undefined);
				case 'safe':
					return new Response(encrypted.ciphertext.slice(0), {
						status: 200
					});
				case 'down':
					return new Response(null, { status: 502 });
				default:
					return json({ reason: 'MCS_MEDIA_NOT_CLEAN' }, 403);
			}
		}
		if (url.startsWith(verdictBase)) {
			const verdict = VERDICTS[scenario];
			return verdict
				? json({ verdict })
				: new Response(null, { status: 404 });
		}
		return new Response(null, { status: 404 });
	};

	return () => {
		globalThis.fetch = originalFetch;
		window.__ORISO_RUNTIME_CONFIG__ = previousConfig;
		setMatrixClientServiceRef(previousService);
		resetMediaContentScannerSession();
		forgetSenderAiConsents();
		forgetOwnUploadPreviews();
	};
};

/**
 * Renders `children` with an encrypted demo picture once the scanner
 * stand-in is in place. `asSender` also keeps the picture as the sender's own
 * upload, so it shows blurred behind the check. `consentOf` is the Matrix id
 * of the one person in the room who allowed the AI check.
 */
export const AiImageCheckScannerFixture = ({
	scenario,
	asSender = false,
	consentOf,
	children
}: {
	scenario: AiScannerScenario;
	asSender?: boolean;
	consentOf?: string;
	children: (attachment: ChatAttachment, file: ChatFile) => React.ReactNode;
}) => {
	const [attachment, setAttachment] = React.useState<ChatAttachment | null>(
		null
	);
	React.useEffect(() => {
		let restore: (() => void) | undefined;
		let cancelled = false;
		void (async () => {
			const blob = await demoPng();
			const { encryptedBlob, file } = await encryptMatrixAttachment(
				new File([blob], AI_CHECK_DEMO_FILE.name, { type: 'image/png' })
			);
			if (cancelled) return;
			const encrypted: Encrypted = {
				file: { ...file, url: MXC },
				ciphertext: await encryptedBlob.arrayBuffer(),
				blob
			};
			if (cancelled) return;
			restore = install(scenario, encrypted, consentOf);
			if (asSender) {
				rememberOwnUploadPreview(MXC, blob);
			}
			setAttachment({
				title: AI_CHECK_DEMO_FILE.name,
				downloadUrl: '',
				mxcUrl: MXC,
				type: 'image',
				mediaType: 'image/png',
				size: blob.size,
				width: 480,
				height: 480,
				encryptedFile: encrypted.file
			});
		})();
		return () => {
			cancelled = true;
			restore?.();
		};
	}, [scenario, asSender, consentOf]);
	return attachment ? <>{children(attachment, AI_CHECK_DEMO_FILE)}</> : null;
};
