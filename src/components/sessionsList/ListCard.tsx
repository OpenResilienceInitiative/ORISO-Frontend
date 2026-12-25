import * as React from 'react';
import clsx from 'clsx';
import { STANDALONE_EDGES, type ListGroupEdges } from './listRows';
import '../sessionsListItem/sessionsListItem.styles';

/**
 * The class names of a list card's frame: its outline, corners and gaps in
 * the conversation list (ORISO-Frontend#2598). The one place that maps a
 * row's edges to the outline classes; `ListCard` and the conversation card
 * both use it.
 */
export const listCardClassName = ({
	edges = STANDALONE_EDGES,
	active = false,
	grouped = false
}: {
	edges?: Partial<ListGroupEdges>;
	active?: boolean;
	grouped?: boolean;
}) =>
	clsx(
		'sessionsListItem',
		active && 'sessionsListItem--active',
		edges.isBeforeActive && 'sessionsListItem--beforeActive',
		edges.isAfterActive && 'sessionsListItem--afterActive',
		grouped && 'sessionsListItem--grouped',
		grouped &&
			(edges.isGroupStart ?? true) &&
			'sessionsListItem--groupStart',
		grouped && (edges.isGroupEnd ?? true) && 'sessionsListItem--groupEnd'
	);

type ListCardProps = React.HTMLAttributes<HTMLDivElement> & {
	/** Where the card sits in the outline, from `buildListRows`. */
	edges?: Partial<ListGroupEdges>;
	active?: boolean;
	/**
	 * Joins the list's one outline (the scroller of `SessionsList`). Off, the
	 * card stands alone with its own gap and corners (the rail, previews).
	 */
	grouped?: boolean;
};

/**
 * The frame every row of the conversation list sits in. It owns the outline,
 * the corners and the gaps; its child draws the surface
 * (`sessionsListItem__content`) and never sees an outline class.
 */
export const ListCard = ({
	edges,
	active,
	grouped,
	className,
	children,
	...rest
}: ListCardProps) => (
	<div
		{...rest}
		className={clsx(
			listCardClassName({ edges, active, grouped }),
			className
		)}
	>
		{children}
	</div>
);
