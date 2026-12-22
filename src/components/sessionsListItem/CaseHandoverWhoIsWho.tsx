import * as React from 'react';
import clsx from 'clsx';
import type { CaseHandoverWhoIsWhoLine } from './useCaseHandoverCard';

/**
 * Frank (2 Dec 2026): a case found in the handover search says who is who
 * instead of its hidden messages — "Ratsuchende:r", then "Berater:in: ‹Name›",
 * each on its own line. The role the search was about stands out (darker and
 * bolder, not colour alone). Below them, where there is room, the hint that
 * the messages stay hidden; an appointment takes that row instead.
 * Each line ends in an ellipsis rather than wrapping into the marks.
 */
export const CaseHandoverWhoIsWho = ({
	lines,
	hint
}: {
	lines: CaseHandoverWhoIsWhoLine[];
	hint?: string;
}) => (
	<div
		className="sessionsListItem__whoIsWho"
		data-cy="case-handover-who-is-who"
	>
		{lines.map((line) => (
			<div
				key={line.kind}
				className={clsx(
					'sessionsListItem__subject',
					'sessionsListItem__whoIsWhoLine',
					line.matched && 'sessionsListItem__whoIsWhoLine--matched'
				)}
				data-role={line.kind}
				data-role-only={line.roleOnly || undefined}
				data-matched={line.matched || undefined}
			>
				{line.text}
			</div>
		))}
		{hint && (
			<div className="sessionsListItem__subject sessionsListItem__whoIsWhoLine sessionsListItem__whoIsWhoLine--hint">
				{hint}
			</div>
		)}
	</div>
);
