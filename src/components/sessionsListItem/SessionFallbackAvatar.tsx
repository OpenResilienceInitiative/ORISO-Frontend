import * as React from 'react';
import { ReactComponent as BellIcon } from '../../resources/img/icons/notification_bell.svg';
import './sessionFallbackAvatar.styles.scss';

/**
 * The avatar of a chat whose consulting type the list does not know: the
 * standard circle with a bell from the icon set, so the card keeps the shape
 * of every other card (Frank, 2026-11-30: "ein Fallback, der immer einen
 * Kreis einfordert").
 */
export const SessionFallbackAvatar = () => (
	<div
		className="sessionFallbackAvatar"
		aria-hidden="true"
		data-testid="session-fallback-avatar"
	>
		<BellIcon focusable="false" />
	</div>
);
