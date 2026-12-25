import * as React from 'react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isPracticeMode } from '../../practice/practiceMode';
import { EmptyState, type EmptyStateVariant } from '../emptyState/EmptyState';
import { hasFinePointer } from './SelectionSearchLayer';
import '../session/session.styles';
import './caseHandoverSearchHelp.styles';

/**
 * The tips shown on later visits, in this order, each as its own view in
 * the empty state's circle. "Suche verfeinern" is marking a name on a found
 * card (#2718).
 */
export const CASE_HANDOVER_HELP_TIPS = [
	{ id: 'severalCases', variant: 'case-handover-several-cases' },
	{ id: 'allOfPerson', variant: 'case-handover-all-of-person' },
	{ id: 'circleCount', variant: 'case-handover-circle-count' },
	{ id: 'markName', variant: 'case-handover-mark-name' }
] as const satisfies readonly { id: string; variant: EmptyStateVariant }[];

type HelpTip = (typeof CASE_HANDOVER_HELP_TIPS)[number];

/**
 * The tips this device rotates through. Marking a name needs a fine
 * pointer, like the feature itself; without one that tip is left out.
 */
const tipsHere = (): readonly HelpTip[] =>
	hasFinePointer()
		? CASE_HANDOVER_HELP_TIPS
		: CASE_HANDOVER_HELP_TIPS.filter((tip) => tip.id !== 'markName');

/** What was shown last: the main view, a tip, or nothing yet. */
type LastView = 'none' | 'main' | number;

const STORED_MAIN = 'main';

const viewStorageKey = (userId: string) =>
	`oriso.caseHandover.searchHelpTip.${userId}`;

/**
 * The view shown last to this person. Anything unreadable — no storage, an
 * unknown value, an index out of range — counts as nothing shown yet.
 */
const readLastView = (userId: string, tips: readonly HelpTip[]): LastView => {
	try {
		const stored = window.localStorage.getItem(viewStorageKey(userId));
		if (stored === STORED_MAIN) return 'main';
		// Plain digits only: Number('') and Number(' ') are 0, Number('1e0') is 1.
		const index =
			stored !== null && /^\d+$/.test(stored) ? Number(stored) : -1;
		const known = index >= 0 && index < tips.length;
		return known ? index : 'none';
	} catch {
		return 'none';
	}
};

/** First visit: the main view; later visits: the tips in turn. */
const nextView = (last: LastView, count: number): 'main' | number =>
	last === 'none' ? 'main' : last === 'main' ? 0 : (last + 1) % count;

/**
 * One view per visit, remembered per person in this browser. Without
 * storage (private window, blocked) every visit shows the main view.
 */
const useVisitView = (userId: string) => {
	const [tips] = useState(tipsHere);
	const [view] = useState(() =>
		isPracticeMode()
			? STORED_MAIN
			: nextView(readLastView(userId, tips), tips.length)
	);
	useEffect(() => {
		if (isPracticeMode()) return;
		try {
			window.localStorage.setItem(
				viewStorageKey(userId),
				view === 'main' ? STORED_MAIN : String(view)
			);
		} catch {
			// No storage: the next visit shows the main view again.
		}
	}, [view, userId]);
	return view === 'main' ? null : tips[view];
};

interface CaseHandoverSearchHelpProps {
	/** Whose visits rotate the views. */
	userId: string;
}

/**
 * ADR-024 #6 (#2716): the right pane before the first case is chosen in the
 * case-handover search. Built like the pane with no conversation selected
 * (Frank, 2 Dec 2026): the empty state's circle, a title and a short text,
 * nothing else. The first visit shows how to choose cases (zoom on
 * "Fall auswählen", tick, on to the next case, tick); later visits show one
 * tip each, in the same circle. Played once; reduced motion shows the last
 * frame. Nothing in it can be clicked or focused.
 */
export const CaseHandoverSearchHelp = ({
	userId
}: CaseHandoverSearchHelpProps) => {
	const { t: translate } = useTranslation();
	const tip = useVisitView(userId);
	const title = tip
		? translate(`caseHandover.searchHelp.tips.${tip.id}.title`)
		: translate('caseHandover.searchHelp.main.title');

	return (
		<section
			className="session session--empty caseHandoverSearchHelp"
			aria-label={title}
			data-cy="case-handover-search-help"
			data-view={tip ? tip.id : 'main'}
		>
			<EmptyState
				className="session__emptyState"
				headline={title}
				variant={tip ? tip.variant : 'case-handover'}
			>
				<p className="caseHandoverSearchHelp__text">
					{tip ? (
						translate(`caseHandover.searchHelp.tips.${tip.id}.text`)
					) : (
						<>
							{translate('caseHandover.searchHelp.main.line1')}
							<br />
							{translate('caseHandover.searchHelp.main.line2')}
						</>
					)}
				</p>
			</EmptyState>
		</section>
	);
};
