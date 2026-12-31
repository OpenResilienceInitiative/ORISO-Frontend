import * as React from 'react';
import {
	ATTACHMENT_TRANSLATE_FOR_TYPE,
	formatAttachmentSize
} from '../messageSubmitInterface/attachmentHelpers';
import { useTranslation } from 'react-i18next';
import { apiUrl } from '../../resources/scripts/endpoints';
import { useCallback } from 'react';
import { decryptMatrixAttachment } from '../../utils/matrixEncryptedAttachment';
import {
	isAttachmentReleased,
	rememberReleasedAttachment
} from './releasedAttachments';
import {
	fetchAuthenticatedMatrixMedia,
	useAuthenticatedMatrixMediaUrl
} from '../../utils/matrixAuthenticatedMedia';
import {
	downloadAiScannedEncryptedMedia,
	downloadOwnRiskEncryptedMedia,
	downloadScannedEncryptedMedia,
	isMediaContentScannerEnabled,
	isMediaImageCheckEnabled,
	isOwnRiskDownloadAvailable,
	type MediaAiScanOutcome
} from '../../services/mediaContentScanner';
import { getOwnUploadPreview } from '../../utils/ownUploadPreviews';
import { AiImageSafeLabel, type AiImageCheckState } from './AiImageCheckBadge';
import { AiImageOwnRiskDialog } from './AiImageOwnRiskDialog';
import {
	NotificationsContext,
	NOTIFICATION_TYPE_ERROR
} from '../../globalState';
import { apiPostError, ERROR_LEVEL_WARN } from '../../api/apiPostError';
import { getIconForAttachmentType } from './messageHelpers';
import { AttachmentCard } from './AttachmentCard';
import { AttachmentGate, AttachmentGateStatus } from './AttachmentGate';
import { AiImageScanAnimation } from './AiImageScanAnimation';
import { VoicePlayer } from '../voicePlayer/VoicePlayer';
import {
	galleryItem,
	imageGalleryAttributes
} from '../imageViewer/imageGallery';
import { useImageViewerLauncher } from '../imageViewer/useImageViewerLauncher';
import type { ChatAttachment, ChatFile } from './chatAttachmentTypes';
import type { SenderAiConsentState } from '../../hooks/useSenderAiConsent';
import { voiceDurationMsFromFileName } from '../../utils/voiceMessageFileName';
import {
	isVoiceMessageHeard,
	markVoiceMessageHeard
} from '../../utils/heardVoiceMessages';

/**
 * Media check state of an attachment (WP-4, epic ORISO-Admin#366):
 * `unchecked` keeps images unloaded until explicitly revealed, `blocked`
 * never renders or links the file, and `safe` renders normally.
 *
 * `error` is the fail-closed outcome added with the content scanner
 * (ADR-019, #1072): the file was not judged at all — scanner unreachable,
 * timed out, or answered something we cannot read. It is withheld exactly as
 * strictly as `blocked`, and only worded differently, because telling someone
 * their file was rejected when in truth nothing checked it is a lie.
 */
export type MediaCheckState = 'unchecked' | 'safe' | 'blocked' | 'error';

interface MessageAttachmentProps {
	attachment: ChatAttachment;
	file: ChatFile;
	hasRenderedMessage: boolean;
	rid: string;
	t?: string;
	mediaCheckState?: MediaCheckState;
	/** featureMediaInlineDisplay* for the chat type: off = plain file card, no preview. */
	inlineDisplayEnabled?: boolean;
	/** The sender knows their own recording, so it waits for Play. */
	isOwnMessage?: boolean;
	/**
	 * #2976: the AI image check is on for this room (Träger × chat type,
	 * resolved by the caller). Pictures then go through the AI scanner path
	 * and their state comes from its outcome. Off keeps today's path exactly.
	 */
	aiImageCheckActive?: boolean;
	/**
	 * #2976: nobody knows yet whether the check is on for this room, because
	 * the agency's settings are loading or could not be read. The picture is
	 * withheld (fail-closed); no scanner is asked until the answer is there.
	 */
	aiImageCheckUnresolved?: 'loading' | 'unavailable';
	/** Reads the agency's settings again after they were unavailable. */
	onRetryAiImageCheckPolicy?: () => void;
	/**
	 * Whether the sender allowed the AI check of this picture (product
	 * decision, 30 Dec 2026). Only `given` sends it to the AI; without it the
	 * picture takes the virus-only path and is shown as not AI-checked.
	 */
	aiImageCheckConsent?: SenderAiConsentState;
	/** Looks the consent up again before a picture is sent once more. */
	onRecheckAiImageCheckConsent?: () => void;
	/** Reports the safety mark for the time rail: checking, approved or none. */
	onAiImageCheckChange?: (state: AiImageCheckState | null) => void;
}

/** Every AI image check outcome that does not release the picture. */
type AiImageCheckRefusal = Exclude<MediaAiScanOutcome, { state: 'safe' }>;

const NOT_ENCRYPTED = 'not_encrypted';
const ENCRYPTED = 'encrypted';
const IS_DECRYPTING = 'is_decrypting';
const DECRYPTION_ERROR = 'decryption_error';
const DECRYPTION_FINISHED = 'decryption_finished';

interface AttachmentPreparation {
	pending: boolean;
	objectUrl: string | null;
	/** Aborted when this picture or its check path is gone. */
	unmounted: AbortController;
}

/**
 * - `ai`: through the AI image check (#2976).
 * - `notAiChecked`: the check is on, but the AI does not get this picture. It
 *   goes the way of `plain` and says that no AI looked at it.
 * - `held`: not known yet, nothing is fetched.
 * - `plain`: everything the check is not about.
 */
type CheckPath = 'plain' | 'ai' | 'notAiChecked' | 'held';

/**
 * Which way a file has to take before it may be shown. The AI only gets
 * encrypted pictures (the scanner path needs the file keys), and only with
 * the sender's consent.
 */
const checkPathOf = (props: MessageAttachmentProps): CheckPath => {
	const isPicture =
		props.file.type?.startsWith('image/') ||
		props.attachment.type === 'image';
	const isEncrypted = Boolean(props.attachment.encryptedFile);
	if (!isPicture) return 'plain';
	if (!props.aiImageCheckActive) {
		return isEncrypted && props.aiImageCheckUnresolved ? 'held' : 'plain';
	}
	if (!isEncrypted) return 'notAiChecked';
	if (props.aiImageCheckConsent === 'loading') return 'held';
	return props.aiImageCheckConsent === 'given' ? 'ai' : 'notAiChecked';
};

export const MessageAttachment = (props: MessageAttachmentProps) => {
	const encryptedFile = props.attachment.encryptedFile;
	const checkPath = checkPathOf(props);
	// Attachment state belongs to the file, even when the message reuses this
	// slot — and to the check it went through: bytes the virus scan released
	// must not pass for checked once the AI image check is on.
	const attachmentKey =
		encryptedFile || props.t === 'e2e'
			? JSON.stringify([
					props.rid,
					props.file.id,
					props.file.type,
					encryptedFile?.url ?? props.attachment.downloadUrl,
					encryptedFile?.hashes?.sha256,
					checkPath
				])
			: undefined;

	return (
		<MessageAttachmentContent
			key={attachmentKey}
			contentProps={props}
			releaseKey={attachmentKey}
			checkPath={checkPath}
		/>
	);
};

const MessageAttachmentContent = ({
	contentProps: props,
	releaseKey,
	checkPath
}: {
	contentProps: MessageAttachmentProps;
	releaseKey?: string;
	checkPath: CheckPath;
}) => {
	const { t: translate, i18n } = useTranslation();
	const { addNotification } = React.useContext(NotificationsContext);
	const matrixEncryptedFile = props.attachment.encryptedFile;
	const isMatrixEncryptedAttachment = Boolean(matrixEncryptedFile);
	const isEncryptedAttachment =
		props.t === 'e2e' || isMatrixEncryptedAttachment;

	const [encryptedFile, setEncryptedFile] = React.useState<string | null>(
		null
	);
	const preparation = React.useRef<AttachmentPreparation | null>(null);
	React.useLayoutEffect(() => {
		const owner: AttachmentPreparation = {
			pending: false,
			objectUrl: null,
			unmounted: new AbortController()
		};
		preparation.current = owner;
		return () => {
			preparation.current = null;
			// Also when the consent was withdrawn: the check path is the key.
			owner.unmounted.abort();
			// Release the URL even if its state update never committed.
			if (owner.objectUrl) {
				window.URL.revokeObjectURL(owner.objectUrl);
			}
		};
	}, []);
	const [attachmentStatus, setAttachmentStatus] = React.useState(
		isEncryptedAttachment ? ENCRYPTED : NOT_ENCRYPTED
	);
	/** Verdict from the content scanner; `null` until one has been asked for. */
	const [scanVerdict, setScanVerdict] = React.useState<
		'blocked' | 'error' | null
	>(null);
	const isAiImageCheck = checkPath === 'ai';
	const isNotAiChecked = checkPath === 'notAiChecked';
	// Fail-closed: the room's switch or the sender's consent is not known yet,
	// so nothing is fetched.
	const isAiCheckOpen = checkPath === 'held';
	const isAiGated = isAiImageCheck || isAiCheckOpen;
	/** Outcome of the AI image check when it did not release the picture. */
	const [aiRefusal, setAiRefusal] =
		React.useState<AiImageCheckRefusal | null>(null);
	const [isOwnRiskDialogOpen, setIsOwnRiskDialogOpen] = React.useState(false);
	const [isOwnRiskPending, setIsOwnRiskPending] = React.useState(false);
	/** The own-risk copy: a download only, never shown inline. */
	const [ownRiskUrl, setOwnRiskUrl] = React.useState<string | null>(null);
	/** Names the own-risk request that may still answer; a retry ends it. */
	const ownRiskRequest = React.useRef(0);
	const decryptFile = useCallback(async () => {
		const owner = preparation.current;
		if (
			!owner ||
			isAiCheckOpen ||
			owner.pending ||
			owner.objectUrl ||
			attachmentStatus === DECRYPTION_ERROR
		)
			return;

		// Attachments are encrypted by Matrix media handling; those
		// attachments (old pre-migration data) cannot be decrypted.
		if (!matrixEncryptedFile) {
			setAttachmentStatus(DECRYPTION_ERROR);
			return;
		}

		owner.pending = true;
		setAttachmentStatus(IS_DECRYPTING);

		const isCurrent = () => preparation.current === owner;
		const finish = (bytes: ArrayBuffer) => {
			if (!isCurrent()) {
				return;
			}
			const blob = new Blob([bytes], { type: props.file.type });
			owner.objectUrl = window.URL.createObjectURL(blob);
			setEncryptedFile(owner.objectUrl);
			setAttachmentStatus(DECRYPTION_FINISHED);
			rememberReleasedAttachment(releaseKey);
		};

		// Voice loads without being asked and says so in place, so a chat of
		// unavailable recordings must not stack one notification per message.
		const notifyFailure = () => {
			if (props.file.type?.startsWith('audio/')) {
				return;
			}
			addNotification({
				notificationType: NOTIFICATION_TYPE_ERROR,
				title: translate('e2ee.attachment.error.title'),
				text: translate('e2ee.attachment.error.text'),
				closeable: true,
				timeout: 60000
			});
		};

		// With a content scanner deployed (ADR-019), the scanner download
		// service supplies verified plaintext after approval. Rejections and
		// errors keep the attachment withheld.
		const scan = isMediaContentScannerEnabled();
		try {
			if (isAiImageCheck) {
				const outcome = await downloadAiScannedEncryptedMedia(
					matrixEncryptedFile,
					owner.unmounted.signal
				);
				if (outcome.state === 'safe') {
					finish(outcome.data);
				} else if (isCurrent()) {
					setAiRefusal(outcome);
					setAttachmentStatus(ENCRYPTED);
				}
				return;
			}
			if (scan) {
				const outcome =
					await downloadScannedEncryptedMedia(matrixEncryptedFile);
				if (outcome.verdict === 'safe') {
					finish(outcome.data);
				} else if (isCurrent()) {
					setScanVerdict(outcome.verdict);
					setAttachmentStatus(ENCRYPTED);
				}
				return;
			}

			const ciphertextUri = matrixEncryptedFile.url;
			if (!ciphertextUri) {
				setAttachmentStatus(DECRYPTION_ERROR);
				return;
			}
			// The authenticated media helper uses the Matrix token (#1487).
			const response = await fetchAuthenticatedMatrixMedia(ciphertextUri);
			if (!isCurrent()) {
				return;
			}
			const ciphertext = await response.arrayBuffer();
			if (!isCurrent()) {
				return;
			}
			finish(
				await decryptMatrixAttachment(ciphertext, matrixEncryptedFile)
			);
		} catch (error) {
			if (!isCurrent()) {
				return;
			}
			if (isAiImageCheck) {
				setAiRefusal({ state: 'unreachable', reason: 'client-error' });
				setAttachmentStatus(ENCRYPTED);
				return;
			}
			if (scan) {
				setScanVerdict('error');
				setAttachmentStatus(ENCRYPTED);
				return;
			}
			setAttachmentStatus(DECRYPTION_ERROR);
			notifyFailure();
			const failure = error instanceof Error ? error : undefined;
			void apiPostError({
				name: failure?.name,
				message: failure?.message,
				stack: failure?.stack,
				level: ERROR_LEVEL_WARN
			});
		} finally {
			owner.pending = false;
		}
	}, [
		attachmentStatus,
		isAiCheckOpen,
		isAiImageCheck,
		matrixEncryptedFile,
		props.file.type,
		addNotification,
		releaseKey,
		translate
	]);

	const getAttachmentIcon = useCallback((type: string) => {
		const Icon = getIconForAttachmentType(type);
		if (Icon) {
			return <Icon aria-hidden="true" focusable="false" />;
		}
		return null;
	}, []);

	// Helper to build URL - if downloadUrl is already a full URL, use it as-is
	const buildUrl = useCallback((link: string) => {
		if (!link) return '';
		// If link already starts with http:// or https://, it's a full URL
		if (link.startsWith('http://') || link.startsWith('https://')) {
			return link;
		}
		// Self-contained sources (object URLs, inline data) must pass through.
		if (link.startsWith('blob:') || link.startsWith('data:')) {
			return link;
		}
		// Otherwise, prepend apiUrl
		return apiUrl + link;
	}, []);

	// Check if it's an image to display preview
	const isImage =
		props.file.type?.startsWith('image/') ||
		props.attachment.type === 'image';
	const isAudio = props.file.type?.startsWith('audio/');

	// Prefer the canonical duration encoded in the file name so sender and
	// receiver show the same length; VoicePlayer falls back to the duration
	// reported by the audio element when the name carries none.
	const durationMsFromFileName = voiceDurationMsFromFileName(
		props.file?.name || props.attachment?.title || ''
	);
	const durationFromFileName =
		durationMsFromFileName === null ? null : durationMsFromFileName / 1000;

	// A long chat must not fetch and decrypt every old recording (#1140). The
	// player needs no bytes to stand there, so they follow when the message
	// comes into view and is still unheard, otherwise on Play. Without a length
	// in the file name it loads in view too, or the player would show 0:00.
	const voiceMediaUrl =
		matrixEncryptedFile?.url ??
		props.attachment.mxcUrl ??
		props.attachment.downloadUrl;
	const [isVoiceWanted, setIsVoiceWanted] = React.useState(false);
	const [isVoiceLoadFailed, setIsVoiceLoadFailed] = React.useState(false);
	// Read once: the list is parsed from storage and only matters before loading.
	const [wasVoiceHeard] = React.useState(
		() => Boolean(isAudio) && isVoiceMessageHeard(voiceMediaUrl)
	);
	const voicePlayerRef = React.useRef<HTMLDivElement>(null);
	const isVoiceWaiting = isAudio && !isVoiceWanted;
	const loadVoiceInView =
		durationFromFileName === null ||
		(!props.isOwnMessage && !wasVoiceHeard);

	React.useEffect(() => {
		const player = voicePlayerRef.current;
		if (
			!isVoiceWaiting ||
			!loadVoiceInView ||
			!player ||
			typeof IntersectionObserver === 'undefined'
		) {
			return;
		}
		const observer = new IntersectionObserver(
			(entries) => {
				if (entries.some((entry) => entry.isIntersecting)) {
					setIsVoiceWanted(true);
				}
			},
			{ rootMargin: '200px' }
		);
		observer.observe(player);
		return () => observer.disconnect();
	}, [isVoiceWaiting, loadVoiceInView]);

	const [revealed, setRevealed] = React.useState(false);
	const mediaCheckState = props.mediaCheckState ?? 'safe';
	const inlineDisplayEnabled = props.inlineDisplayEnabled ?? true;
	// With the AI image check on, the check replaces the human reveal of a
	// live-chat picture (#2976): it starts at once, nothing is shown before.
	const revealedMediaState: MediaCheckState =
		mediaCheckState === 'unchecked' && (revealed || isAiGated)
			? 'safe'
			: mediaCheckState;
	// A scanner verdict outranks anything the event metadata claimed: it is the
	// only judgement made on the actual bytes.
	const effectiveMediaState: MediaCheckState =
		scanVerdict ?? revealedMediaState;
	const showImagePreview = isImage && inlineDisplayEnabled;
	const isAwaitingReveal =
		isImage && effectiveMediaState === 'unchecked' && !revealed;
	const attachmentDimensions = props.attachment;

	// Authenticated media (#1487): unencrypted homeserver media has no URL a
	// browser can use on its own — `<img src>`, `<a href>` and an audio source
	// cannot carry a bearer token. The bytes are fetched with the Matrix access
	// token and handed on as an object URL instead. `null` while the media must
	// not be requested at all: an unrevealed guest image, withheld media, or an
	// encrypted attachment (whose ciphertext goes through decryptFile).
	const needsAuthenticatedMedia =
		Boolean(props.attachment.mxcUrl) && !isEncryptedAttachment;
	const authenticatedMediaUrl = useAuthenticatedMatrixMediaUrl(
		needsAuthenticatedMedia &&
			!isAwaitingReveal &&
			!isVoiceWaiting &&
			!isVoiceLoadFailed &&
			effectiveMediaState !== 'blocked' &&
			effectiveMediaState !== 'error'
			? props.attachment.mxcUrl
			: null,
		props.file.type,
		// Without this Play would keep saying it is loading.
		isAudio ? () => setIsVoiceLoadFailed(true) : undefined
	);
	// One resolved source for every plain consumer below: the image preview,
	// the download anchor and the voice player.
	const plainMediaUrl = needsAuthenticatedMedia
		? (authenticatedMediaUrl ?? '')
		: buildUrl(props.attachment.downloadUrl);
	const imageUrl = isImage ? plainMediaUrl : null;

	// An encrypted attachment cannot be shown before the scanner has judged it,
	// so the verdict is fetched as soon as the attachment renders rather than
	// behind a click. Not while an image is still waiting to be revealed — that
	// gate exists precisely so nothing is fetched yet. Without a scanner
	// deployed the existing unlock flow stays in place, except for voice, which
	// has no gate: its bytes come once they are wanted, scanner or not.
	// W15: neither has an attachment released earlier in this session.
	React.useEffect(() => {
		if (
			!isAiCheckOpen &&
			((isMatrixEncryptedAttachment && isMediaContentScannerEnabled()) ||
				isAiImageCheck ||
				(isEncryptedAttachment && isAudio) ||
				isAttachmentReleased(releaseKey)) &&
			attachmentStatus === ENCRYPTED &&
			scanVerdict === null &&
			aiRefusal === null &&
			ownRiskUrl === null &&
			!isAwaitingReveal &&
			!isVoiceWaiting
		) {
			void decryptFile();
		}
	}, [
		attachmentStatus,
		decryptFile,
		aiRefusal,
		isAiCheckOpen,
		isAiImageCheck,
		isAudio,
		isAwaitingReveal,
		isEncryptedAttachment,
		isMatrixEncryptedAttachment,
		isVoiceWaiting,
		ownRiskUrl,
		releaseKey,
		scanVerdict
	]);

	const revealUncheckedImage = () => {
		setRevealed(true);
		if (isEncryptedAttachment && attachmentStatus === ENCRYPTED) {
			void decryptFile();
		}
	};

	const renderImagePreview = (src: string) => (
		<span
			className="attachmentCard__preview"
			style={
				attachmentDimensions.width && attachmentDimensions.height
					? {
							aspectRatio: `${attachmentDimensions.width} / ${attachmentDimensions.height}`
						}
					: undefined
			}
		>
			<img src={src} alt={props.attachment.title} />
		</span>
	);

	// Full-screen viewer: the preview opens it, stepping through the other
	// images of the same conversation that already show a preview.
	const { open: openViewer, viewer: imageViewer } = useImageViewerLauncher();
	const previewAction = (src: string) => {
		const item = galleryItem({
			src,
			title: props.attachment.title,
			fileName: props.file.name
		});
		return {
			label: translate('attachments.viewer.open', {
				name: props.attachment.title
			}),
			attributes: imageGalleryAttributes(item),
			onOpen: (trigger: HTMLButtonElement) => openViewer(trigger, item)
		};
	};

	const sizeBytes = props.attachment.size;
	const locale = (i18n?.language || i18n?.resolvedLanguage)?.split('@')[0];
	const fileMeta = (
		<>
			{translate(ATTACHMENT_TRANSLATE_FOR_TYPE[props.file.type])}
			{typeof sizeBytes === 'number' &&
			sizeBytes > 0 &&
			Number.isFinite(sizeBytes)
				? ` | ${formatAttachmentSize(sizeBytes, locale)}`
				: null}
			{isNotAiChecked && (
				<>
					{' | '}
					<span>
						{translate('attachments.aiImageCheck.notChecked')}
					</span>
				</>
			)}
		</>
	);

	// Both run on the scanner, which answers once for the whole file. So they
	// are shown running side by side, never as a sequence the client cannot see.
	const scanStatus = (): AttachmentGateStatus => {
		if (!isMediaContentScannerEnabled()) {
			return {
				kind: 'working',
				label: translate('attachments.gate.decrypting')
			};
		}
		if (!isImage || isNotAiChecked || !isMediaImageCheckEnabled()) {
			return {
				kind: 'working',
				label: translate('attachments.gate.checking')
			};
		}
		return {
			kind: 'working',
			label: translate('attachments.gate.checkingImage'),
			// The scan runs over the whole frame instead of a glyph in the middle
			// (product owner, 11 Dec 2026). Reduced motion gets a still frame.
			overlay: <AiImageScanAnimation />,
			checks: [
				{
					label: translate('attachments.gate.checkVirus'),
					state: 'running'
				},
				{
					label: translate('attachments.gate.checkImage'),
					state: 'running'
				}
			]
		};
	};

	// #2976: the safety mark in the time rail follows the real outcome.
	const aiImageCheckReport: AiImageCheckState | null =
		!isAiImageCheck ||
		ownRiskUrl ||
		effectiveMediaState === 'blocked' ||
		effectiveMediaState === 'error'
			? null
			: attachmentStatus === DECRYPTION_FINISHED
				? 'approved'
				: aiRefusal
					? null
					: 'checking';
	const onAiImageCheckChange = React.useRef(props.onAiImageCheckChange);
	React.useEffect(() => {
		onAiImageCheckChange.current = props.onAiImageCheckChange;
	});
	React.useEffect(() => {
		if (isAiImageCheck) {
			onAiImageCheckChange.current?.(aiImageCheckReport);
		}
	}, [aiImageCheckReport, isAiImageCheck]);

	const confirmOwnRiskDownload = async () => {
		setIsOwnRiskDialogOpen(false);
		const owner = preparation.current;
		if (!owner || !matrixEncryptedFile) {
			return;
		}
		const request = ++ownRiskRequest.current;
		setIsOwnRiskPending(true);
		// The same file through the virus-only scanner (#2976).
		const outcome =
			await downloadOwnRiskEncryptedMedia(matrixEncryptedFile);
		// A retry in the meantime asked for a new judgement of the picture;
		// this copy belongs to the old one and must not open past it.
		if (
			preparation.current !== owner ||
			ownRiskRequest.current !== request
		) {
			return;
		}
		setIsOwnRiskPending(false);
		if (outcome.verdict === 'safe') {
			const blob = new Blob([outcome.data], { type: props.file.type });
			owner.objectUrl = window.URL.createObjectURL(blob);
			setOwnRiskUrl(owner.objectUrl);
		} else if (outcome.verdict === 'blocked') {
			// The virus scan refused it too: nobody gets it.
			setAiRefusal({
				state: 'notSafe',
				reason: outcome.reason,
				retryable: false
			});
		} else {
			setAiRefusal({ state: 'unreachable', reason: outcome.reason });
		}
	};

	const aiGateStatus = (): AttachmentGateStatus => {
		const retryLabel = translate('attachments.aiImageCheck.retry');
		const onRetry = () => {
			ownRiskRequest.current += 1;
			setIsOwnRiskPending(false);
			setAiRefusal(null);
			if (isAiCheckOpen) {
				props.onRetryAiImageCheckPolicy?.();
			} else {
				props.onRecheckAiImageCheckConsent?.();
			}
		};
		const canRetry =
			!isAiCheckOpen || Boolean(props.onRetryAiImageCheckPolicy);
		// Own risk only where a virus-checked path exists to fetch it, and only
		// once it is known that the check applies: the download is the answer to
		// an open verdict, not a way around settings nobody could read.
		const canOwnRisk = !isAiCheckOpen && isOwnRiskDownloadAvailable();
		const riskyActionLabel = canOwnRisk
			? translate('attachments.aiImageCheck.riskyDownload')
			: undefined;
		const onRiskyAction =
			canOwnRisk && !isOwnRiskPending
				? () => setIsOwnRiskDialogOpen(true)
				: undefined;
		const refusal =
			aiRefusal?.state ??
			(isAiCheckOpen && props.aiImageCheckUnresolved === 'unavailable'
				? 'unreachable'
				: undefined);
		if (isAiCheckOpen && !refusal) {
			// Whether the AI checks this picture is still being looked up.
			return {
				kind: 'working',
				label: translate('attachments.gate.checkingImage')
			};
		}
		switch (refusal) {
			case 'notSafe':
				return {
					kind: 'blocked',
					label: translate('attachments.aiImageCheck.notSafe'),
					...(aiRefusal?.state === 'notSafe' &&
						aiRefusal.retryable && { retryLabel, onRetry })
				};
			case 'uncertain':
				return {
					kind: 'uncertain',
					label: translate('attachments.aiImageCheck.uncertain'),
					riskyActionLabel,
					onRiskyAction
				};
			case 'unreachable':
				return {
					kind: 'error',
					label: translate('attachments.aiImageCheck.unavailable'),
					...(canRetry && { retryLabel, onRetry }),
					riskyActionLabel,
					onRiskyAction
				};
			default:
				return {
					kind: 'working',
					label: translate('attachments.aiImageCheck.checking'),
					// Loops while the check runs (the one exception to
					// play-once, product owner 10 Dec 2026).
					overlay: <AiImageScanAnimation />
				};
		}
	};

	const gateAspectRatio =
		attachmentDimensions.width && attachmentDimensions.height
			? `${attachmentDimensions.width} / ${attachmentDimensions.height}`
			: undefined;

	// For non-encrypted files, wrap in download link
	const downloadUrl = plainMediaUrl;
	const gateActionLabel = translate(
		isMediaContentScannerEnabled()
			? 'attachments.gate.check'
			: 'attachments.gate.decrypt'
	);

	const renderVoiceAttachment = useCallback(
		(src?: string) => (
			<VoicePlayer
				src={src}
				containerRef={voicePlayerRef}
				onRequestSource={() => setIsVoiceWanted(true)}
				onPlayStart={() => markVoiceMessageHeard(voiceMediaUrl)}
				durationSec={durationFromFileName}
				// The surrounding message already draws the bubble; it also
				// sets --voicePlayer-tile-idle for own messages.
				bubble="none"
				fill
				showMeta={false}
			/>
		),
		[durationFromFileName, voiceMediaUrl]
	);

	if (effectiveMediaState === 'blocked' || effectiveMediaState === 'error') {
		// Fail-closed: withheld media is neither rendered nor linked (ADR-019).
		// `error` means nothing judged the file, so it is withheld just as
		// strictly — only the wording differs, because claiming a file was
		// rejected when no check ran would be untrue.
		return (
			<AttachmentGate
				mimeType={props.file.type}
				fileName={props.attachment.title}
				meta={fileMeta}
				status={
					effectiveMediaState === 'error'
						? {
								kind: 'error',
								label: translate(
									'attachments.mediaCheck.error'
								),
								retryLabel: translate('attachments.gate.retry'),
								// Only a verdict of our own can be asked for again.
								onRetry:
									scanVerdict === 'error'
										? () => setScanVerdict(null)
										: undefined
							}
						: {
								kind: 'blocked',
								label: translate(
									'attachments.mediaCheck.blocked'
								)
							}
				}
			/>
		);
	}

	if (isAiGated && ownRiskUrl) {
		return (
			<AttachmentCard
				action={{
					kind: 'download',
					href: ownRiskUrl,
					fileName: props.file.name
				}}
				icon={getAttachmentIcon(props.file.type)}
				fileName={props.attachment.title}
				meta={translate('attachments.aiImageCheck.ownRisk.ready')}
				actionLabel={translate('attachments.download.aria', {
					name: props.attachment.title
				})}
				actionHint={translate('attachments.download.hintImage')}
			/>
		);
	}

	if (isAiGated && attachmentStatus !== DECRYPTION_FINISHED) {
		return (
			<>
				<AttachmentGate
					mimeType={props.file.type}
					fileName={props.attachment.title}
					meta={fileMeta}
					aspectRatio={gateAspectRatio}
					status={aiGateStatus()}
					// Only the sender's own copy from this device, never the
					// recipient's: theirs is still with the scanner.
					backdropUrl={
						props.isOwnMessage
							? getOwnUploadPreview(matrixEncryptedFile?.url)
							: undefined
					}
				/>
				<AiImageOwnRiskDialog
					open={isOwnRiskDialogOpen}
					fileName={props.attachment.title}
					onConfirm={() => void confirmOwnRiskDownload()}
					onCancel={() => setIsOwnRiskDialogOpen(false)}
				/>
			</>
		);
	}

	if (isAwaitingReveal) {
		return (
			<AttachmentGate
				mimeType={props.file.type}
				fileName={props.attachment.title}
				meta={fileMeta}
				aspectRatio={gateAspectRatio}
				status={{
					kind: 'gate',
					actionLabel: translate('attachments.mediaCheck.reveal'),
					hint: translate('attachments.mediaCheck.unchecked'),
					onAction: revealUncheckedImage
				}}
			/>
		);
	}

	if (isVoiceLoadFailed) {
		return (
			<AttachmentGate
				mimeType={props.file.type}
				fileName={props.attachment.title}
				meta={fileMeta}
				status={{
					kind: 'error',
					label: translate('attachments.gate.loadFailed'),
					retryLabel: translate('attachments.gate.retry'),
					onRetry: () => setIsVoiceLoadFailed(false)
				}}
			/>
		);
	}

	if (isAudio && attachmentStatus !== DECRYPTION_ERROR) {
		return renderVoiceAttachment(
			(isEncryptedAttachment ? encryptedFile : downloadUrl) || undefined
		);
	}

	return (
		<>
			{!isEncryptedAttachment ? (
				<AttachmentCard
					action={
						// Authenticated media (#1487): until the bytes have
						// been fetched there is no URL to link to, and an
						// empty href would navigate the page. The card stays
						// unlinked instead of pretending to be downloadable.
						downloadUrl
							? {
									kind: 'download',
									href: downloadUrl,
									fileName: props.file.name
								}
							: { kind: 'none' }
					}
					icon={
						!showImagePreview && getAttachmentIcon(props.file.type)
					}
					fileName={props.attachment.title}
					meta={fileMeta}
					actionLabel={translate('attachments.download.aria', {
						name: props.attachment.title
					})}
					actionHint={translate(
						props.attachment.type === 'image'
							? 'attachments.download.hintImage'
							: 'attachments.download.hintFile'
					)}
					preview={
						showImagePreview && imageUrl
							? renderImagePreview(imageUrl)
							: undefined
					}
					previewAction={
						showImagePreview && imageUrl
							? previewAction(imageUrl)
							: undefined
					}
				/>
			) : // Encrypted file - clickable to decrypt/download
			encryptedFile && attachmentStatus === DECRYPTION_FINISHED ? (
				<AttachmentCard
					action={{
						kind: 'download',
						href: encryptedFile,
						fileName: props.file.name
					}}
					icon={
						!showImagePreview && getAttachmentIcon(props.file.type)
					}
					fileName={props.attachment.title}
					// #2976: cleared by the AI image check — shown and opened
					// in place, marked safe instead of offered as a download.
					meta={isAiImageCheck ? <AiImageSafeLabel /> : fileMeta}
					hideActionIcon={isAiImageCheck && showImagePreview}
					actionLabel={translate('attachments.download.aria', {
						name: props.attachment.title
					})}
					actionHint={translate(
						props.attachment.type === 'image'
							? 'attachments.download.hintImage'
							: 'attachments.download.hintFile'
					)}
					preview={
						showImagePreview
							? renderImagePreview(encryptedFile)
							: undefined
					}
					previewAction={
						showImagePreview
							? previewAction(encryptedFile)
							: undefined
					}
				/>
			) : (
				<AttachmentGate
					mimeType={props.file.type}
					fileName={props.attachment.title}
					meta={fileMeta}
					aspectRatio={gateAspectRatio}
					status={
						attachmentStatus === IS_DECRYPTING
							? scanStatus()
							: attachmentStatus === DECRYPTION_ERROR
								? {
										kind: 'error',
										label: translate(
											'e2ee.attachment.decryption_error'
										)
									}
								: {
										kind: 'gate',
										actionLabel: gateActionLabel,
										// Starts with the visible label so voice
										// control can activate what it sees.
										ariaLabel: `${gateActionLabel}: ${props.attachment.title} — ${translate(
											'e2ee.attachment.encrypted'
										)}`,
										hint: translate(
											'attachments.gate.encryptedHint'
										),
										onAction: () => decryptFile()
									}
					}
				/>
			)}
			{imageViewer}
		</>
	);
};
