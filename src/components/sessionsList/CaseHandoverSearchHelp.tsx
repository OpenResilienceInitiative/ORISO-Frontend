import * as React from 'react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '../emptyState/EmptyState';
import { EmptyStateAnimation } from '../emptyState/EmptyStateAnimation';
import tipSeveralCases from '../../resources/animations/caseHandover/tip_several_cases.json';
import tipAllOfPerson from '../../resources/animations/caseHandover/tip_all_of_person.json';
import tipCircleCount from '../../resources/animations/caseHandover/tip_circle_count.json';
import '../session/session.styles';
import './caseHandoverSearchHelp.styles';

/**
 * The pro tips, one per visit, in this order.
 *
 * TODO(#2718): add `{ id: 'markName', animation: tipMarkName }` (import
 * `resources/animations/caseHandover/tip_mark_name.json`; the text is
 * `caseHandover.searchHelp.tips.markName`) once marking a name on a found
 * card is on dev. Until then the tip would describe something that does
 * not exist yet.
 */
export const CASE_HANDOVER_HELP_TIPS = [
	{ id: 'severalCases', animation: tipSeveralCases },
	{ id: 'allOfPerson', animation: tipAllOfPerson },
	{ id: 'circleCount', animation: tipCircleCount }
] as const;

const tipStorageKey = (userId: string) =>
	`oriso.caseHandover.searchHelpTip.${userId}`;

/** The tip shown last to this person, or -1 (none yet, or no storage). */
const readLastTip = (userId: string) => {
	try {
		const stored = window.localStorage.getItem(tipStorageKey(userId));
		const index = stored === null ? -1 : Number(stored);
		const known =
			Number.isInteger(index) &&
			index >= 0 &&
			index < CASE_HANDOVER_HELP_TIPS.length;
		return known ? index : -1;
	} catch {
		return -1;
	}
};

/**
 * One tip per visit, the next one each time; remembered per person in this
 * browser. Without storage (private window, blocked) the first tip shows.
 */
const useRotatingTip = (userId: string) => {
	const [index] = useState(
		() => (readLastTip(userId) + 1) % CASE_HANDOVER_HELP_TIPS.length
	);
	useEffect(() => {
		try {
			window.localStorage.setItem(tipStorageKey(userId), String(index));
		} catch {
			// No storage: the next visit shows the first tip again.
		}
	}, [index, userId]);
	return CASE_HANDOVER_HELP_TIPS[index];
};

interface CaseHandoverSearchHelpProps {
	/** Whose visits rotate the pro tip. */
	userId: string;
}

/**
 * ADR-024 #6 (#2716): the right pane before the first case is chosen in the
 * case-handover search. Built like the pane with no conversation selected
 * (Frank, 2 Dec 2026): the empty state's circle with a line animation in the
 * coffee cup's style (zoom on "Fall auswählen", tick, on to the next case,
 * tick), one short title, one sentence the same for every search (Frank,
 * 2 Dec 2026: no names) — and one pro tip per visit with its own
 * small animation. Played once; reduced motion shows the last frame.
 * Nothing in it can be clicked or focused.
 */
export const CaseHandoverSearchHelp = ({
	userId
}: CaseHandoverSearchHelpProps) => {
	const { t: translate } = useTranslation();
	const tip = useRotatingTip(userId);
	const title = translate('caseHandover.searchHelp.title');

	return (
		<section
			className="session session--empty caseHandoverSearchHelp"
			aria-label={title}
			data-cy="case-handover-search-help"
		>
			<EmptyState
				className="session__emptyState"
				headline={title}
				variant="case-handover"
			>
				<p className="caseHandoverSearchHelp__sentence">
					{translate('caseHandover.searchHelp.sentence')}
				</p>
				<div
					className="caseHandoverSearchHelp__tip"
					data-cy="case-handover-search-help-tip"
					data-tip={tip.id}
				>
					<EmptyStateAnimation
						animationData={tip.animation}
						variant={`case-handover-tip-${tip.id}`}
					/>
					<p className="caseHandoverSearchHelp__tipText">
						<strong>
							{translate('caseHandover.searchHelp.proTip')}
						</strong>{' '}
						{translate(`caseHandover.searchHelp.tips.${tip.id}`)}
					</p>
				</div>
			</EmptyState>
		</section>
	);
};
