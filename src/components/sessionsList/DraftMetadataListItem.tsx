import * as React from 'react';
import type { IUserDraftItem } from '../../api/apiUserDrafts';
import { ListCard } from './ListCard';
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

const formatDraftTime = (timestamp?: string | null) => {
	const time = normalizeTimestamp(timestamp);
	if (!time) {
		return '';
	}
	const diffMin = Math.max(0, Math.floor((Date.now() - time) / 60000));
	if (diffMin < 1) return 'now';
	if (diffMin < 60) return `${diffMin}m`;
	const diffHours = Math.floor(diffMin / 60);
	if (diffHours < 24) return `${diffHours}h`;
	return `${Math.floor(diffHours / 24)}d`;
};

/**
 * A saved draft without a matching conversation, in the "Entwürfe" filter.
 * It sits in the list's frame like every row (FE#2598).
 */
export const DraftMetadataListItem = ({
	draft,
	onOpen,
	translate,
	grouped = false,
	edges
}: {
	draft: IUserDraftItem;
	onOpen: (draft: IUserDraftItem) => void;
	translate: (key: string) => string;
	/** Joins the list's one outline like every other row (FE#2598). */
	grouped?: boolean;
	edges?: ListGroupEdges;
}) => (
	// The frame is the list item: the row is a button, which cannot be one (#1338).
	<ListCard
		role="listitem"
		className="sessionsListItem--read sessionsListItem--draft"
		grouped={grouped}
		edges={edges}
	>
		<button
			type="button"
			className="sessionsListItem__content sessionsListDraftItem"
			data-cy="sessions-list-draft-item"
			onClick={() => onOpen(draft)}
			disabled={!draft.actionPath}
		>
			<span className="sessionsListDraftItem__tag">
				{translate('sessionList.toolbar.chips.drafts')}
			</span>
			<span className="sessionsListDraftItem__title">
				{draft.title || translate('drafts.center.untitledChat')}
			</span>
			<span className="sessionsListDraftItem__meta">
				{formatDraftTime(draft.updatedAt)}
			</span>
			<span className="sessionsListDraftItem__hint">
				{translate('sessionList.toolbar.draftMetadataOnly')}
			</span>
		</button>
	</ListCard>
);
