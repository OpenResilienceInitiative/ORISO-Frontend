import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { useTranslation } from 'react-i18next';
import { AttachmentCard } from './AttachmentCard';
import { AttachmentGate, type AttachmentGateStatus } from './AttachmentGate';
import { AiImageScanAnimation } from './AiImageScanAnimation';
import { useImageViewerLauncher } from '../imageViewer/useImageViewerLauncher';
import {
	galleryItem,
	imageGalleryAttributes
} from '../imageViewer/imageGallery';
import { ReactComponent as AiImageCheckIcon } from '../../resources/img/icons/ai-image-check.svg';
import './message.styles';

/**
 * Every state an image goes through in a room where the Träger switched the
 * AI image check on (ADR-019, product owner decisions of 9 and 10 Dec 2026):
 *
 * - **checking**: a scan runs over the whole square frame (Lottie, loops while
 *   the check runs, the one allowed exception to play-once). The sender sees their
 *   own picture blurred behind it; a recipient never does, their copy is still
 *   with the scanner.
 * - **safe**: shown at once, opens full screen in the existing image viewer.
 *   No download glyph; "Bild sicher" with the safety mark instead.
 * - **not safe**: withheld, opened by nobody.
 * - **uncertain** and **check not reachable**: withheld, but anyone may fetch
 *   the file at their own risk (operator decision, amends ADR-019 fail-closed).
 * - **check switched off**: the ordinary card with download.
 *
 * The state texts live under `attachments.aiImageCheck` in every locale.
 */
const meta = {
	title: 'Components/Chat/AI image check/States',
	parameters: { layout: 'padded' }
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const demoImage = `data:image/svg+xml;utf8,${encodeURIComponent(
	'<svg xmlns="http://www.w3.org/2000/svg" width="480" height="320" viewBox="0 0 480 320"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b9d7ea"/><stop offset="1" stop-color="#f3e3c3"/></linearGradient></defs><rect width="480" height="320" fill="url(#g)"/><circle cx="380" cy="80" r="36" fill="#f6c453"/><path d="M0 260 L120 150 L220 240 L320 170 L480 280 L480 320 L0 320 Z" fill="#6f8f6a"/></svg>'
)}`;

const FILE = {
	mimeType: 'image/png',
	fileName: 'ausblick.png',
	meta: 'PNG · 1,20 MB',
	aspectRatio: '1 / 1'
};

type StateKey = 'checking' | 'notSafe' | 'uncertain' | 'unavailable';

/** The gate statuses, worded from `attachments.aiImageCheck`. */
const useAiImageCheckStatuses = (): Record<StateKey, AttachmentGateStatus> => {
	const { t } = useTranslation();
	const riskyActionLabel = t('attachments.aiImageCheck.riskyDownload');
	return {
		checking: {
			kind: 'working',
			label: t('attachments.aiImageCheck.checking'),
			overlay: <AiImageScanAnimation />
		},
		notSafe: {
			kind: 'blocked',
			label: t('attachments.aiImageCheck.notSafe')
		},
		uncertain: {
			kind: 'uncertain',
			label: t('attachments.aiImageCheck.uncertain'),
			riskyActionLabel,
			onRiskyAction: () => undefined
		},
		unavailable: {
			kind: 'error',
			label: t('attachments.aiImageCheck.unavailable'),
			retryLabel: t('attachments.aiImageCheck.retry'),
			onRetry: () => undefined,
			riskyActionLabel,
			onRiskyAction: () => undefined
		}
	};
};

const Gate = ({
	state,
	backdrop = false
}: {
	state: StateKey;
	backdrop?: boolean;
}) => {
	const statuses = useAiImageCheckStatuses();
	return (
		<AttachmentGate
			{...FILE}
			status={statuses[state]}
			backdropUrl={backdrop ? demoImage : undefined}
		/>
	);
};

const Column = ({ children }: { children: React.ReactNode }) => (
	<div style={{ display: 'grid', gap: 24, maxWidth: 340 }}>{children}</div>
);

const Labelled = ({
	title,
	children
}: {
	title: string;
	children: React.ReactNode;
}) => (
	<section style={{ display: 'grid', gap: 8 }}>
		<h3
			style={{
				margin: 0,
				font: '500 13px/18px Inter, system-ui, sans-serif',
				color: 'var(--m3-on-surface-variant, #444748)'
			}}
		>
			{title}
		</h3>
		{children}
	</section>
);

const SafeLabel = () => {
	const { t } = useTranslation();
	return (
		<span
			style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
			className="aiImageCheckSafe"
		>
			<AiImageCheckIcon
				aria-hidden="true"
				focusable="false"
				style={{
					width: 14,
					height: 14,
					color: 'var(--oriso-primary-text, var(--m3-primary, #a5000a))'
				}}
			/>
			{t('attachments.aiImageCheck.safe')}
		</span>
	);
};

/** The cleared picture: shown in place, opens in the real image viewer. */
const SafeImage = () => {
	const { t } = useTranslation();
	const { open, viewer } = useImageViewerLauncher();
	const item = galleryItem({
		src: demoImage,
		title: FILE.fileName,
		fileName: FILE.fileName
	});
	return (
		<>
			<AttachmentCard
				action={{ kind: 'download', href: demoImage, fileName: FILE.fileName }}
				fileName={FILE.fileName}
				meta={<SafeLabel />}
				hideActionIcon
				actionLabel={t('attachments.download.aria', { name: FILE.fileName })}
				preview={
					<span className="attachmentCard__preview">
						<img src={demoImage} alt={FILE.fileName} />
					</span>
				}
				previewAction={{
					label: t('attachments.viewer.open', { name: FILE.fileName }),
					attributes: imageGalleryAttributes(item),
					onOpen: (trigger) => open(trigger, item)
				}}
			/>
			{viewer}
		</>
	);
};

const SwitchedOff = () => {
	const { t } = useTranslation();
	return (
		<AttachmentCard
			action={{ kind: 'download', href: demoImage, fileName: FILE.fileName }}
			fileName={FILE.fileName}
			meta={FILE.meta}
			actionLabel={t('attachments.download.aria', { name: FILE.fileName })}
			actionHint={t('attachments.download.hintImage')}
			preview={
				<span className="attachmentCard__preview">
					<img src={demoImage} alt={FILE.fileName} />
				</span>
			}
		/>
	);
};

export const Overview: Story = {
	name: 'Alle Zustände',
	render: () => (
		<div
			style={{
				display: 'grid',
				gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 340px))',
				gap: 24,
				alignItems: 'start'
			}}
		>
			<Labelled title="1 · Prüfung läuft (Empfänger)">
				<Gate state="checking" />
			</Labelled>
			<Labelled title="2 · Prüfung läuft (Absender, eigenes Bild)">
				<Gate state="checking" backdrop />
			</Labelled>
			<Labelled title="3 · Bild sicher">
				<SafeImage />
			</Labelled>
			<Labelled title="4 · Nicht sicher">
				<Gate state="notSafe" />
			</Labelled>
			<Labelled title="5 · Nicht eindeutig">
				<Gate state="uncertain" />
			</Labelled>
			<Labelled title="6 · Prüfung nicht erreichbar">
				<Gate state="unavailable" />
			</Labelled>
			<Labelled title="7 · KI-Bildprüfung aus">
				<SwitchedOff />
			</Labelled>
		</div>
	)
};

export const Checking: Story = {
	name: 'Prüfung läuft',
	render: () => (
		<Column>
			<Gate state="checking" />
			<Gate state="checking" backdrop />
		</Column>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		// Announced as running, with no pretend percentage.
		const status = await canvas.findAllByRole('status');
		await expect(status[0]).toHaveTextContent('Die KI prüft das Bild');
		await expect(
			canvasElement.querySelectorAll('.attachmentGate__overlay .aiImageScan')
		).toHaveLength(2);
		// Only the sender's own card shows the picture, and only blurred.
		const backdrops = canvasElement.querySelectorAll(
			'.attachmentGate__backdrop'
		);
		await expect(backdrops).toHaveLength(1);
		await expect(backdrops[0]).toHaveAttribute('alt', '');
	}
};

export const Safe: Story = {
	name: 'Bild sicher — öffnet im Vollbild',
	render: () => (
		<Column>
			<SafeImage />
		</Column>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText('Bild sicher')).toBeVisible();
		// No download glyph once the check cleared the picture.
		await expect(
			canvasElement.querySelector('.attachmentCard__action')
		).toBeNull();
		await userEvent.click(
			canvas.getByRole('button', { name: 'ausblick.png im Vollbild öffnen' })
		);
		const body = within(canvasElement.ownerDocument.body);
		await expect(await body.findByRole('dialog')).toBeVisible();
	}
};

export const NotSafe: Story = {
	name: 'Nicht sicher',
	render: () => (
		<Column>
			<Gate state="notSafe" />
		</Column>
	),
	play: async ({ canvasElement }) => {
		// Neither shown nor linked, and no way around it.
		await expect(canvasElement.querySelector('img')).toBeNull();
		await expect(canvasElement.querySelector('a')).toBeNull();
		await expect(canvasElement.querySelector('button')).toBeNull();
	}
};

export const Uncertain: Story = {
	name: 'Nicht eindeutig — auf eigenes Risiko',
	render: () => (
		<Column>
			<Gate state="uncertain" />
		</Column>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole('button', { name: 'Auf eigenes Risiko herunterladen' })
		).toBeEnabled();
		await expect(canvasElement.querySelector('img')).toBeNull();
	}
};

export const Unavailable: Story = {
	name: 'Prüfung nicht erreichbar — erneut prüfen',
	render: () => (
		<Column>
			<Gate state="unavailable" />
		</Column>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole('button', { name: 'Erneut prüfen' })
		).toBeVisible();
		await expect(
			canvas.getByRole('button', { name: 'Auf eigenes Risiko herunterladen' })
		).toBeVisible();
	}
};

/**
 * The sender's own picture sits blurred behind every state, not only the scan:
 * the state glyph has to stay on top of it.
 */
export const UnavailableOverSenderImage: Story = {
	name: 'Prüfung nicht erreichbar — über dem eigenen Bild',
	render: () => (
		<Column>
			<Gate state="unavailable" backdrop />
		</Column>
	),
	play: async ({ canvasElement }) => {
		const backdrop = canvasElement.querySelector(
			'.attachmentGate__backdrop'
		) as HTMLElement;
		const glyph = canvasElement.querySelector(
			'.attachmentGate__stage .attachmentGate__glyph'
		) as HTMLElement;
		await expect(backdrop).not.toBeNull();
		await expect(glyph).toBeVisible();
		// Positioned after the backdrop in the stage, so it paints above it.
		await expect(getComputedStyle(glyph).position).toBe('relative');
		const box = glyph.getBoundingClientRect();
		const topmost = canvasElement.ownerDocument.elementFromPoint(
			box.left + box.width / 2,
			box.top + box.height / 2
		);
		await expect(glyph.contains(topmost)).toBe(true);
	}
};

export const SwitchedOffCard: Story = {
	name: 'KI-Bildprüfung aus — Download wie bisher',
	render: () => (
		<Column>
			<SwitchedOff />
		</Column>
	),
	play: async ({ canvasElement }) => {
		await expect(
			canvasElement.querySelector('.attachmentCard__action')
		).toHaveAttribute('title', 'Bild herunterladen');
	}
};
