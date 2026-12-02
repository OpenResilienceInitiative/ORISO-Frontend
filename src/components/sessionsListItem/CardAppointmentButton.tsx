import * as React from 'react';
import { useId, useState } from 'react';
import '../teamDiscussion/teamDiscussion.styles.scss';
import './cardAppointmentButton.styles.scss';
import { AppointmentKindGlyph } from '../sessionsList/timeline/AppointmentKindGlyph';
import type { EntryModality } from '../sessionsList/timeline/timelineModel';

/**
 * Batch case handover (Frank, 2 Dec 2026): while a card's row holds the select
 * split button, its appointment shrinks to this 32px round button beside it,
 * the same circle as the Supervision and Direkteinladung marks. Hover or
 * keyboard focus shows the appointment in a dark tooltip (WCAG 1.4.13: stays
 * while hovered, Escape dismisses); a click opens the room, as the date does.
 */
export const CardAppointmentButton = ({
	label,
	modality,
	onOpen
}: {
	/** e.g. "Nächster Termin: Di 1. Dez 22:00–23:00"; also the accessible name. */
	label: string;
	modality?: EntryModality;
	onOpen?: () => void;
}) => {
	const tipId = useId();
	const [hovered, setHovered] = useState(false);
	const [focused, setFocused] = useState(false);
	const [dismissed, setDismissed] = useState(false);
	const open = (hovered || focused) && !dismissed;
	return (
		<span
			className="cardAppointmentButton"
			data-open={open || undefined}
			onMouseEnter={() => setHovered(true)}
			onMouseLeave={() => {
				setHovered(false);
				setDismissed(false);
			}}
		>
			<button
				type="button"
				className="teamDiscussionBadge teamDiscussionBadge--channel cardAppointmentButton__button"
				aria-label={label}
				aria-describedby={tipId}
				data-cy="session-card-appointment-mark"
				onFocus={() => setFocused(true)}
				onBlur={() => {
					setFocused(false);
					setDismissed(false);
				}}
				onKeyDown={(event) => {
					if (event.key === 'Escape') {
						setDismissed(true);
						return;
					}
					// Enter/Space activate this button, not the enclosing card.
					if (event.key === 'Enter' || event.key === ' ') {
						event.stopPropagation();
					}
				}}
				onClick={(event) => {
					event.stopPropagation();
					onOpen?.();
				}}
			>
				<AppointmentKindGlyph modality={modality} />
			</button>
			<span
				role="tooltip"
				id={tipId}
				className="cardAppointmentButton__tip"
				data-cy="session-card-appointment-tooltip"
			>
				{label}
			</span>
		</span>
	);
};
