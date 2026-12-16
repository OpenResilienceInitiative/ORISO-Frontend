import * as React from 'react';
import { useRef } from 'react';
import type { CSSProperties } from 'react';
import clsx from 'clsx';
import { useTranslation } from 'react-i18next';
import type { ThreadSummary } from '../../utils/threadSummaries';
import { ResizableHandle } from '../sessionsList/ResizableHandle';
// The handle's own styles travel with it — same as SessionSearchPanel,
// SessionListCreateChat and ListSearchField do. Without this the bar renders
// unstyled wherever this panel is mounted on its own (Storybook), and in the
// app it would only work by accident, via whatever else pulled the sheet in.
import '../sessionsList/sessionsList.styles.scss';

export type ThreadListPanelProps = {
	summaries: ThreadSummary[];
	unreadRootIds?: ReadonlySet<string>;
	unknownRootLabel?: string;
	repliesLabel?: (count: number) => string;
	onSelectRoot: (rootId: string) => void;
	/** Extra class on the panel, e.g. to anchor it under a pennant. */
	className?: string;
	/** Id of the list, e.g. for the opener's aria-controls. */
	id?: string;
	/** Inline position, e.g. to keep a pennant's menu on screen. */
	style?: CSSProperties;
};

/**
 * Presentational Threads dropdown list (session chrome).
 * Preview text is expected to already be plain via `computeThreadSummaries`.
 *
 * The entries live in their own scroll container so the drag bar can sit
 * beside them: the bar is positioned against the panel, and anything inside a
 * scrolling box would scroll away with the content it is meant to control
 * (ORISO-Frontend#1196 job 2). The panel is a fixed-width dropdown, so the bar
 * runs in scroll-only mode — there is no width here to drag.
 */
export const ThreadListPanel = ({
	summaries,
	unreadRootIds,
	unknownRootLabel,
	repliesLabel,
	onSelectRoot,
	className,
	id,
	style
}: ThreadListPanelProps) => {
	const scrollRef = useRef<HTMLDivElement | null>(null);
	const { t } = useTranslation();
	const resolvedUnknown = unknownRootLabel ?? t('message.thread.unknownRoot');
	const resolvedReplies =
		repliesLabel ??
		((count: number) => t('message.thread.replies', { count }));

	return (
		<div
			className={clsx('session__threadListPanel', className)}
			style={style}
		>
			<div
				className="session__threadListScroll"
				ref={scrollRef}
				id={id}
				role="menu"
			>
				{summaries.map((summary) => (
					<button
						key={summary.rootId}
						type="button"
						role="menuitem"
						className="session__threadListEntry"
						onClick={() => onSelectRoot(summary.rootId)}
					>
						{unreadRootIds?.has(summary.rootId) && (
							<span
								className="session__threadListUnreadDot"
								aria-hidden
							/>
						)}
						{unreadRootIds?.has(summary.rootId) && (
							<span className="sr-only">
								{t('message.thread.pennantUnread')},{' '}
							</span>
						)}
						<span className="session__threadListEntryPreview">
							{summary.rootPreview || resolvedUnknown}
						</span>
						<span className="session__threadListEntryMeta">
							{resolvedReplies(summary.replyCount)}
						</span>
					</button>
				))}
			</div>
			<ResizableHandle
				mode="scroll"
				scrollTargetRef={scrollRef}
				className="sessionsList__resizeHandle--inset"
			/>
		</div>
	);
};
