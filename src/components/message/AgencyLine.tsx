import * as React from 'react';
import clsx from 'clsx';
import { ReactComponent as AgencyIcon } from '../../resources/img/icons/chat-agency-house-heart.svg';
import type { AgencyLineParts } from './messageNameUtils';
import './agencyLine.styles.scss';

interface AgencyLineProps {
	agency: AgencyLineParts;
	/**
	 * `incoming`: icon, postcode, name (left-aligned under the sender).
	 * `own`: name, postcode, icon — the house sits on the avatar side and the
	 * name shortens toward the left, away from it (Frank, 2 Dec 2026).
	 */
	side: 'incoming' | 'own';
	className: string;
	iconClassName: string;
}

/**
 * The counselling centre under a counsellor's name: the postcode in its own
 * small container, the centre name in one line, shortened with an ellipsis
 * when it is long. The full line stays in the tooltip and is read in full.
 */
export const AgencyLine = ({
	agency,
	side,
	className,
	iconClassName
}: AgencyLineProps) => {
	const full = [agency.postcode, agency.name].filter(Boolean).join(' ');
	const icon = (
		<AgencyIcon
			data-testid="agency-icon"
			className={clsx('agencyLine__icon', iconClassName)}
			aria-hidden="true"
			focusable="false"
		/>
	);
	const postcode = agency.postcode ? (
		<span className="agencyLine__postcode" data-cy="agency-postcode">
			{agency.postcode}
		</span>
	) : null;
	const name = (
		<span className="agencyLine__name" data-cy="agency-name">
			{agency.name}
		</span>
	);
	return (
		<div
			className={clsx('agencyLine', `agencyLine--${side}`, className)}
			title={full}
		>
			{side === 'own' ? (
				<>
					{name}
					{postcode}
					{icon}
				</>
			) : (
				<>
					{icon}
					{postcode}
					{name}
				</>
			)}
		</div>
	);
};
