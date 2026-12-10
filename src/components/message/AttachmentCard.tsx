import * as React from 'react';
import BlockRoundedIcon from '@mui/icons-material/BlockRounded';
import { ReactComponent as DownloadIcon } from '../../resources/img/icons/download.svg';
import { ReactComponent as LockIcon } from '../../resources/img/icons/lock.svg';
import './attachmentCard.styles.scss';

/**
 * What the card does when it is activated (#994).
 *
 * - `download` renders an anchor, so the browser's own download affordances
 *   (context menu, middle click, "save link as") keep working.
 * - `unlock` renders a button, because decrypting is an action and not a
 *   navigation. It is also the state that must not look downloadable yet.
 * - `none` renders a plain container for blocked media, which by ADR-014 is
 *   neither rendered nor linked.
 */
export type AttachmentCardAction =
	| { kind: 'download'; href: string; fileName: string }
	| { kind: 'unlock'; onUnlock?: () => void; busy?: boolean }
	| { kind: 'none' };

export interface AttachmentCardProps {
	action: AttachmentCardAction;
	/** File-type icon; replaced by the state icon when the card is not downloadable. */
	icon?: React.ReactNode;
	fileName: string;
	/** Type and size, or the decryption/scan state. */
	meta: React.ReactNode;
	/** Image preview or blurred placeholder, rendered above the info row. */
	preview?: React.ReactNode;
	/** Accessible name for the whole card, e.g. "Download report.pdf". */
	actionLabel: string;
	/** Hover hint on the trailing action icon, e.g. "Bild herunterladen". */
	actionHint?: string;
	/**
	 * Hides the trailing download glyph. Used when the AI image check cleared a
	 * picture: it is shown and opened in place, so a download is not the point.
	 */
	hideActionIcon?: boolean;
	blocked?: boolean;
	className?: string;
	/**
	 * Opens the preview full screen. The preview then becomes its own button
	 * and only the info row stays the download link, because one interactive
	 * element cannot sit inside another. Only used with a `download` action.
	 */
	previewAction?: {
		/** Accessible name, e.g. "Open photo.png full screen". */
		label: string;
		onOpen: (trigger: HTMLButtonElement) => void;
		/** Extra data attributes on the button, e.g. for the image gallery. */
		attributes?: Record<`data-${string}`, string>;
	};
}

/**
 * One card for every attachment state (#994).
 *
 * Before this, each of the four states — plain, encrypted, awaiting media
 * check, blocked — built its own markup with its own inline styles, so the
 * same file looked different depending on encryption and scan state. The
 * visual definition now lives in `attachmentCard.styles.scss` on M3 tokens;
 * this component only decides which element carries the action.
 */
export const AttachmentCard = ({
	action,
	icon,
	fileName,
	meta,
	preview,
	actionLabel,
	actionHint,
	hideActionIcon = false,
	blocked = false,
	className,
	previewAction
}: AttachmentCardProps) => {
	const classNames = [
		'attachmentCard',
		blocked && 'attachmentCard--blocked',
		action.kind === 'unlock' && 'attachmentCard--locked',
		action.kind === 'none' && 'attachmentCard--inert',
		className
	]
		.filter(Boolean)
		.join(' ');

	const trailingIcon = hideActionIcon ? null : blocked ? (
		<BlockRoundedIcon aria-hidden="true" focusable="false" />
	) : action.kind === 'download' ? (
		<DownloadIcon aria-hidden="true" focusable="false" />
	) : action.kind === 'unlock' ? (
		<LockIcon aria-hidden="true" focusable="false" />
	) : null;

	const info = (
		<>
			{icon && <span className="attachmentCard__icon">{icon}</span>}
			<span className="attachmentCard__text">
				<span className="attachmentCard__filename" title={fileName}>
					{fileName}
				</span>
				<span className="attachmentCard__meta">{meta}</span>
			</span>
			{trailingIcon && (
				<span className="attachmentCard__action" title={actionHint}>
					{trailingIcon}
				</span>
			)}
		</>
	);

	const body = (
		<>
			{preview}
			<span className="attachmentCard__info">{info}</span>
		</>
	);

	if (action.kind === 'download' && preview && previewAction) {
		return (
			// No group role: the button and the link each carry the file name.
			<div className={`${classNames} attachmentCard--split`}>
				<button
					type="button"
					className="attachmentCard__previewButton"
					aria-label={previewAction.label}
					onClick={(event) =>
						previewAction.onOpen(event.currentTarget)
					}
					{...previewAction.attributes}
				>
					{preview}
				</button>
				<a
					className="attachmentCard__info attachmentCard__infoLink"
					href={action.href}
					download={action.fileName}
					rel="noopener noreferrer"
					aria-label={actionLabel}
				>
					{info}
				</a>
			</div>
		);
	}

	if (action.kind === 'download') {
		return (
			<a
				className={classNames}
				href={action.href}
				download={action.fileName}
				rel="noopener noreferrer"
				aria-label={actionLabel}
			>
				{body}
			</a>
		);
	}

	if (action.kind === 'unlock') {
		return (
			<button
				type="button"
				className={classNames}
				onClick={action.onUnlock}
				disabled={!action.onUnlock || action.busy}
				aria-label={actionLabel}
			>
				{body}
			</button>
		);
	}

	return (
		<div className={classNames} aria-label={actionLabel} role="group">
			{body}
		</div>
	);
};
