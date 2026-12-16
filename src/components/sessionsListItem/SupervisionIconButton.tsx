import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { ReactComponent as SupervisionIcon } from '../../resources/img/icons/supervision_circ_400_24px.svg';
import '../teamDiscussion/teamDiscussion.styles.scss';
import { InfoMark } from '../mark/InfoMark';

interface SupervisionIconButtonProps {
	/** Who supervises the case; shown on hover and read as the name. */
	supervisorNames: string[];
	/** Opens the Supervision side panel; the icon is a button only when given. */
	onOpen?: () => void;
	/** Overrides "Supervision: <names>", e.g. when nobody else supervises. */
	label?: string;
}

/**
 * ORISO-Frontend#2494 (Frank, 24 Nov): the supervised-case marker in a list
 * row is one 32px round icon, like the Team-Besprechung icon next to it
 * (`TeamDiscussionIconButton`). Hover shows "Supervision: <Name>", a click
 * opens the Supervision side panel — big enough to hit on a phone, so the
 * word "Supervision" is not needed in the row.
 */
export const SupervisionIconButton = ({
	supervisorNames,
	onOpen,
	label: labelOverride
}: SupervisionIconButtonProps) => {
	const { t: translate } = useTranslation();
	const label =
		labelOverride ??
		translate('sessionList.supervision.supervisedBy', {
			name: supervisorNames.join(', ')
		});
	const glyph = <SupervisionIcon aria-hidden="true" focusable="false" />;
	// ADR-023 rule 2: nothing to open → an info mark, not a button that
	// still shows a pointer.
	if (!onOpen) {
		return (
			<InfoMark
				label={label}
				tone="supervision"
				testId="supervision-indicator"
				data-tour-target="session-supervision-indicator"
			>
				{glyph}
			</InfoMark>
		);
	}
	return (
		<button
			type="button"
			className="teamDiscussionBadge teamDiscussionBadge--supervision"
			data-testid="supervision-indicator"
			data-tour-target="session-supervision-indicator"
			title={label}
			aria-label={label}
			onKeyDown={(event) => {
				// Enter/Space activate this button, not the enclosing list row.
				if (event.key === 'Enter' || event.key === ' ') {
					event.stopPropagation();
				}
			}}
			onClick={(event) => {
				// The list row is itself clickable: do not also open the chat.
				event.stopPropagation();
				onOpen();
			}}
		>
			{glyph}
		</button>
	);
};
