import * as React from 'react';
import type { IUserDraftItem } from '../../api/apiUserDrafts';
import { ListCard } from './ListCard';
import { TopicTag } from '../topicTag/TopicTag';
import { SessionCardBody } from '../sessionsListItem/SessionCardBody/SessionCardBody';
import { SessionFallbackAvatar } from '../sessionsListItem/SessionFallbackAvatar';
import { ReactComponent as DraftIcon } from '../../resources/img/icons/display-filter-draft.svg';
import type { ListGroupEdges } from './listRows';
import './sessionsList.styles';

const normalizeTimestamp = (value?: string | number | null): number => {
	if (value === null || value === undefined || value === '') {
		return 0;
	}

	if (typeof value === 'number') {
		return value > 1_000_000_000_000 ? value : value * 1000;
	}

	const numericValue = Number(value);
	if (!Number.isNaN(numericValue)) {
		return numericValue > 1_000_000_000_000
			? numericValue
			: numericValue * 1000;
	}

	const parsed = Date.parse(value);
	return Number.isNaN(parsed) ? 0 : parsed;
};

/**
 * A saved draft without a matching conversation, in the "Entwürfe" filter.
 * It is a card like every row (FE#2598, Frank 2026-11-30): the chip row with
 * the date, the standard avatar circle with the draft icon, title, preview.
 */
export const DraftMetadataListItem = ({
	draft,
	onOpen,
	translate,
	locale = 'de',
	grouped = false,
	edges
}: {
	draft: IUserDraftItem;
	onOpen: (draft: IUserDraftItem) => void;
	translate: (key: string) => string;
	/** App language, e.g. `de@informal`; formats the date like other cards. */
	locale?: string;
	/** Joins the list's one outline like every other row (FE#2598). */
	grouped?: boolean;
	edges?: ListGroupEdges;
}) => {
	const time = normalizeTimestamp(draft.updatedAt);
	const date = time
		? new Date(time).toLocaleDateString(locale.split('@')[0])
		: '';
	const title = draft.title || translate('drafts.center.untitledChat');
	const tag = translate('sessionList.draft.tag');
	return (
		// The frame is the list item: the row is a button, which cannot be one (#1338).
		<ListCard
			role="listitem"
			className="sessionsListItem--read sessionsListItem--draft"
			grouped={grouped}
			edges={edges}
		>
			<button
				type="button"
				className="sessionsListItem__content sessionsListItem__content--flow sessionsListDraftItem"
				data-cy="sessions-list-draft-item"
				aria-label={
					date ? `${tag}: ${title}, ${date}` : `${tag}: ${title}`
				}
				onClick={() => onOpen(draft)}
				disabled={!draft.actionPath}
			>
				<div className="sessionsListItem__row">
					<div className="sessionsListItem__rowLeft">
						<TopicTag
							className="sessionsListItem__topic"
							title={tag}
						>
							{tag}
						</TopicTag>
					</div>
					<div className="sessionsListItem__rowRight">
						<div className="sessionsListItem__date">{date}</div>
					</div>
				</div>
				<SessionCardBody
					avatar={
						<div className="sessionsListItem__icon">
							<SessionFallbackAvatar
								icon={DraftIcon}
								testId="draft-avatar"
							/>
						</div>
					}
					name={
						<div className="sessionsListItem__username">
							{title}
						</div>
					}
					preview={
						<span className="sessionsListItem__subject">
							{translate('sessionList.toolbar.draftMetadataOnly')}
						</span>
					}
				/>
			</button>
		</ListCard>
	);
};
