import * as React from 'react';
import { ReactComponent as BellIcon } from '../../resources/img/icons/notification_bell.svg';
import './sessionFallbackAvatar.styles.scss';

/**
 * The avatar of a list row that has no person to show — a chat whose
 * consulting type the list does not know (bell), a saved draft (draft icon):
 * the standard circle with an icon from the icon set, so the row keeps the
 * shape of every other card (Frank, 2026-11-30: "ein Fallback, der immer
 * einen Kreis einfordert").
 */
export const SessionFallbackAvatar = ({
	icon: Icon = BellIcon,
	testId = 'session-fallback-avatar'
}: {
	icon?: React.ComponentType<React.SVGProps<SVGSVGElement>>;
	testId?: string;
}) => (
	<div
		className="sessionFallbackAvatar"
		aria-hidden="true"
		data-testid={testId}
	>
		<Icon focusable="false" />
	</div>
);
