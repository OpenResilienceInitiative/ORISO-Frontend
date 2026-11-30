/**
 * Side panel organism — Figma has no "side panel" of its own: a supervision
 * room or a thread is simply a second, narrower "Chat Room Desktop"
 * (header · timeline · input field). So this is composition only:
 *
 *   <SidePanel header={<PanelHeader …/>} timeline={<MessageTimeline …/>}
 *              composer={<MessageSubmitInterfaceComponent targetRoomId …/>} />
 *
 * Zero bubble or composer CSS here. `variant="inside"` joins the panel to the
 * open chat card (Frank's choice, hairline between the panes);
 * `variant="card"` wraps it in the chat card chrome as a second card.
 */
import * as React from 'react';
import { useEffect, useRef } from 'react';
import { useDockedComposerOffset } from './useDockedComposerOffset';
import { useComposerFocus } from './useComposerFocus';
import './sidePanel.styles.scss';

export type SidePanelVariant = 'inside' | 'card' | 'fullscreen';

export interface SidePanelProps {
	'header': React.ReactNode;
	/** Optional info banner between header and timeline (e.g. supervision reason). */
	'banner'?: React.ReactNode;
	'timeline'?: React.ReactNode;
	/** Content that is not a message log (e.g. an add-on app); replaces the timeline. */
	'content'?: React.ReactNode;
	/** Shown in the timeline slot when `timeline` is empty. */
	'emptyState'?: React.ReactNode;
	'composer'?: React.ReactNode;
	/** Floating switcher (FAB) rendered above the composer. */
	'switcher'?: React.ReactElement<{
		bottomOffset?: number;
		fabHidden?: boolean;
	}>;
	'variant'?: SidePanelVariant;
	/** Accessible name of the region, e.g. "Nebenraum: Supervision". */
	'label': string;
	'className'?: string;
	'data-cy'?: string;
	/** Semantic product-tour anchor, rendered as `data-tour-target`. */
	'data-tour-target'?: string;
}

export const SidePanel = ({
	header,
	banner,
	timeline,
	content,
	emptyState,
	composer,
	switcher,
	variant = 'inside',
	label,
	className,
	'data-cy': dataCy = 'side-panel',
	'data-tour-target': tourTarget
}: SidePanelProps) => {
	const rootRef = useRef<HTMLElement | null>(null);
	const timelineRef = useRef<HTMLDivElement | null>(null);
	const didInitialScrollRef = useRef(false);
	const hasTimeline = React.Children.toArray(timeline).length > 0;
	const switcherOffset = useDockedComposerOffset(rootRef);
	// On the phone (`fullscreen`) the switcher steps back while the person
	// types, as it does over the main chat: the keyboard leaves no room and
	// the FAB would sit on the last bubble (Frank 2026-11-30, #2599).
	const composing = useComposerFocus(rootRef);
	const hideSwitcher =
		switcher?.props.fabHidden === true ||
		(variant === 'fullscreen' && composing);

	// Newest message in view on open and whenever the timeline grows, unless
	// the user has scrolled up to read history. The
	// rows animate in (`.messageItem` enters at scale 0.98) and the editor
	// mounts late, so scroll once more after they have settled.
	useEffect(() => {
		const node = timelineRef.current;
		if (!node) {
			return undefined;
		}
		const firstScroll = !didInitialScrollRef.current;
		didInitialScrollRef.current = true;
		const nearBottom =
			node.scrollHeight - node.scrollTop - node.clientHeight < 120;
		if (!firstScroll && !nearBottom) {
			return undefined;
		}
		const toBottom = () => {
			const node = timelineRef.current;
			if (node) {
				node.scrollTop = node.scrollHeight;
			}
		};
		toBottom();
		const timer = window.setTimeout(toBottom, 400);
		return () => window.clearTimeout(timer);
	}, [timeline]);

	// `card` and `fullscreen` are chat cards of their own: the `.session`
	// class brings the card chrome AND scopes the composer stylesheet
	// (`.session .textarea …`), so nothing is restyled here. `inside` sits
	// within the open chat card and inherits both from it.
	const classes = [
		'sidePanel',
		`sidePanel--${variant}`,
		variant !== 'inside' && 'session',
		className
	]
		.filter(Boolean)
		.join(' ');

	return (
		<aside
			ref={rootRef}
			className={classes}
			aria-label={label}
			data-cy={dataCy}
			data-tour-target={tourTarget}
			tabIndex={-1}
		>
			{header}
			{banner && (
				<div className="sidePanel__banner" data-cy="side-panel-banner">
					{banner}
				</div>
			)}
			{content ? (
				<div
					className="sidePanel__content"
					data-cy="side-panel-content"
				>
					{content}
				</div>
			) : (
				<div
					ref={timelineRef}
					className="sidePanel__timeline"
					role="log"
					aria-live="polite"
					data-cy="side-panel-timeline"
				>
					{hasTimeline ? timeline : emptyState}
				</div>
			)}
			{composer && (
				<div
					className="sidePanel__composer"
					data-cy="side-panel-composer"
				>
					{composer}
				</div>
			)}
			{switcher &&
				React.cloneElement(switcher, {
					bottomOffset: switcherOffset,
					fabHidden: hideSwitcher
				})}
		</aside>
	);
};

export interface InfoBannerProps {
	'title': string;
	'text': string;
	'data-cy'?: string;
}

/**
 * Info banner (supervision reason, "chat starts" note). Column layout so the
 * title never breaks letter by letter in a narrow pane — the
 * `session__supervisionReason` flex-row bug from pre-dev.
 */
export const InfoBanner = ({
	title,
	text,
	'data-cy': dataCy = 'info-banner'
}: InfoBannerProps) => (
	<div className="infoBanner" data-cy={dataCy}>
		<strong className="infoBanner__title">{title}</strong>
		<span className="infoBanner__text">{text}</span>
	</div>
);

export default SidePanel;
