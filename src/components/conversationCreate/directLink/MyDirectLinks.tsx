import * as React from 'react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import ContentCopyOutlinedIcon from '@mui/icons-material/ContentCopyOutlined';
import CheckOutlinedIcon from '@mui/icons-material/CheckOutlined';
import QrCode2OutlinedIcon from '@mui/icons-material/QrCode2Outlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import { ReactComponent as ClockIcon } from '../../../resources/img/icons/clock.svg';
import { FORMAT_ARTWORK } from '../../../resources/img/formats';
import { copyTextToClipboard } from '../../../utils/clipboardHelpers';
import { Switch } from '../../Switch';
import { ArtworkImage } from '../ArtworkImage';
import { DirectLink } from './directLink';
import { DirectLinkMediumIcon } from './DirectLinkMediumIcon';
import { DirectLinkModeChip } from './DirectLinkModeChip';
import { formatScheduledAt } from './directLinkSchedule';
import './directLink.styles.scss';
import '../../directInvitation/directInvitation.styles.scss';

/** How long the check stays on a copied tile. */
const COPIED_MS = 2_000;

interface MyDirectLinksProps {
	links: DirectLink[];
	onToggle: (id: string, active: boolean) => void;
	/** Links whose on/off request is still running: their switch waits. */
	pendingIds?: ReadonlySet<string>;
	onShowQr: (link: DirectLink) => void;
	onCopy?: (url: string) => void | Promise<void>;
	/** #1894: edit name, topic and the temporary switch. */
	onEdit?: (link: DirectLink) => void;
	/** #2597 *3: asks before the link is deleted. */
	onDelete?: (link: DirectLink) => void;
	/** #1894: e.g. the round "Create chat" button, right of the title. */
	headerAction?: React.ReactNode;
	/** #1894: shown instead of the grid while there are no links. */
	emptyState?: React.ReactNode;
	/** #2252 / *19: the overview and the calendar name the list "without appointment". */
	title?: string;
	/** *19: one line under the title. */
	description?: string;
	/**
	 * FE#2494 *2a: `rows` lists each link as one compact row (small medium
	 * icon, name, topic, actions) like the appointments above it; the
	 * illustrated `tiles` stay for "Chat erstellen".
	 */
	variant?: 'tiles' | 'rows';
}

/**
 * #1795: the counsellor's direct links as illustrated tiles with quick copy,
 * QR and on/off. Links are created only in "Create chat"; time windows come later.
 */
export const MyDirectLinks = ({
	links,
	onToggle,
	pendingIds,
	onShowQr,
	onCopy = (url) => copyTextToClipboard(url),
	onEdit,
	onDelete,
	headerAction,
	emptyState,
	title,
	description,
	variant = 'tiles'
}: MyDirectLinksProps) => {
	const { t, i18n } = useTranslation();
	const [copiedId, setCopiedId] = useState<string>();
	const [copyFailed, setCopyFailed] = useState(false);

	useEffect(() => {
		if (!copiedId) return;
		const timer = window.setTimeout(
			() => setCopiedId(undefined),
			COPIED_MS
		);
		return () => window.clearTimeout(timer);
	}, [copiedId]);

	const copy = async (target: DirectLink) => {
		try {
			await onCopy(target.url);
			setCopyFailed(false);
			setCopiedId(target.id);
		} catch {
			setCopiedId(undefined);
			setCopyFailed(true);
		}
	};

	/* Copy, QR, edit, delete and the on/off switch: the same in a tile and a row. */
	const actionsOf = (link: DirectLink) => (
		<>
			<button
				type="button"
				className="myDirectLinks__iconButton"
				aria-label={t('directLink.copy')}
				title={t('directLink.copy')}
				disabled={!link.active}
				onClick={() => void copy(link)}
			>
				{copiedId === link.id ? (
					<CheckOutlinedIcon aria-hidden />
				) : (
					<ContentCopyOutlinedIcon aria-hidden />
				)}
			</button>
			<button
				type="button"
				className="myDirectLinks__iconButton"
				aria-label={t('directLink.list.qr')}
				title={t('directLink.list.qr')}
				disabled={!link.active}
				onClick={() => onShowQr(link)}
			>
				<QrCode2OutlinedIcon aria-hidden />
			</button>
			{onEdit && (
				<button
					type="button"
					className="myDirectLinks__iconButton"
					aria-label={t('directLink.list.edit', {
						name: link.name
					})}
					title={t('directLink.edit.title')}
					onClick={() => onEdit(link)}
				>
					<EditOutlinedIcon aria-hidden />
				</button>
			)}
			{onDelete && (
				<button
					type="button"
					className="myDirectLinks__iconButton"
					aria-label={t('directLink.list.delete', {
						name: link.name
					})}
					title={t('directLink.delete.action')}
					onClick={() => onDelete(link)}
					data-testid="direct-link-delete"
				>
					<DeleteOutlineIcon aria-hidden />
				</button>
			)}
			<Switch
				checked={link.active}
				disabled={pendingIds?.has(link.id)}
				onChange={(active) => onToggle(link.id, active)}
				aria-label={t('directLink.list.active', {
					name: link.name
				})}
			/>
		</>
	);

	const rows = (
		<ul
			className="invitationsOverview__rows"
			data-testid="direct-link-rows"
		>
			{links.map((link) => (
				<li
					key={link.id}
					className={`invitationRow directLinkRow${
						link.active ? '' : ' directLinkRow--off'
					}`}
					data-testid="direct-link-row"
				>
					<span className="invitationRow__time directLinkRow__medium">
						<DirectLinkMediumIcon medium={link.medium} filled />
						{t(`directLink.medium.${link.medium.toLowerCase()}`)}
					</span>
					<div className="invitationRow__body">
						<span className="invitationRow__name">{link.name}</span>
						<span className="invitationRow__meta directLinkRow__meta">
							{link.scheduledAt && (
								<time
									dateTime={link.scheduledAt}
									data-testid="direct-link-scheduled-at"
								>
									{formatScheduledAt(
										link.scheduledAt,
										i18n?.language
									)}
								</time>
							)}
							{link.topic}
							<DirectLinkModeChip link={link} />
						</span>
					</div>
					<div className="invitationRow__actions directLinkRow__actions">
						{actionsOf(link)}
					</div>
				</li>
			))}
		</ul>
	);

	return (
		<section className="myDirectLinks" aria-labelledby="myDirectLinksTitle">
			<header className="myDirectLinks__header">
				<ClockIcon aria-hidden className="myDirectLinks__headerIcon" />
				<h2 id="myDirectLinksTitle" className="myDirectLinks__title">
					{title ?? t('directLink.list.title')}
				</h2>
				{headerAction && (
					<div className="myDirectLinks__headerAction">
						{headerAction}
					</div>
				)}
			</header>
			{description && (
				<p className="myDirectLinks__description">{description}</p>
			)}
			{copyFailed && (
				<p role="alert" className="directLinkCopyError">
					{t('groupChat.shareDialog.copyFailed')}
				</p>
			)}
			{links.length === 0 && emptyState ? (
				emptyState
			) : variant === 'rows' ? (
				rows
			) : (
				<ul className="myDirectLinks__grid">
					{links.map((link) => (
						<li
							key={link.id}
							className={`directLinkTile${
								link.active ? '' : ' directLinkTile--off'
							}`}
						>
							<div className="directLinkTile__media">
								<ArtworkImage
									artwork={FORMAT_ARTWORK[link.medium]}
									alt=""
									aria-hidden
									className="directLinkTile__image"
									sizes="320px"
								/>
								<span className="directLinkTile__badge">
									<DirectLinkMediumIcon
										medium={link.medium}
										filled
									/>
									{t(
										`directLink.medium.${link.medium.toLowerCase()}`
									)}
								</span>
							</div>
							<div className="directLinkTile__body">
								<span className="directLinkTile__name">
									{link.name}
								</span>
								{link.scheduledAt && (
									<time
										className="directLinkTile__time"
										dateTime={link.scheduledAt}
										data-testid="direct-link-scheduled-at"
									>
										{formatScheduledAt(
											link.scheduledAt,
											i18n?.language
										)}
									</time>
								)}
								<span className="directLinkTile__meta">
									{link.topic}
									<DirectLinkModeChip link={link} />
								</span>
								<div className="directLinkTile__actions">
									{actionsOf(link)}
								</div>
							</div>
						</li>
					))}
				</ul>
			)}
		</section>
	);
};
