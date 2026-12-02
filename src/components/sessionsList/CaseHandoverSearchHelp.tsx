import * as React from 'react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import clsx from 'clsx';
import { EmptyState } from '../emptyState/EmptyState';
import {
	CaseHandoverActionButton,
	CaseHandoverMenuItem
} from '../sessionsListItem/CaseHandoverActionButton';

/** Who the handover search is about: a whole centre or picked people. */
export type CaseHandoverSearchScope =
	| { kind: 'agency' }
	| {
			kind: 'person';
			/** Names of the picked people, in the order they were picked. */
			names: string[];
			/** Role of the first picked person, shown under her menu option. */
			role: 'asker' | 'counsellor';
	  };

/**
 * One step of the demo: `rest` unticked, `checked` ticked, `menu` ticked
 * with the chevron's options shown. `still` is where it ends, and the only
 * picture under reduced motion: ticked, options shown.
 */
export type CaseHandoverSearchHelpPhase = 'rest' | 'checked' | 'menu' | 'still';

const LOOP: { phase: CaseHandoverSearchHelpPhase; ms: number }[] = [
	{ phase: 'rest', ms: 1200 },
	{ phase: 'checked', ms: 1400 },
	{ phase: 'menu', ms: 2400 }
];
/** ADR-024 #6: two loops, then it stands still. */
const LOOPS = 2;

/** Read once when the help appears; jsdom has no `matchMedia`. */
const prefersReducedMotion = () =>
	window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** Plays the loop twice and stops on `still`; reduced motion starts there. */
const useDemoPhase = (): CaseHandoverSearchHelpPhase => {
	const [reduced] = useState(prefersReducedMotion);
	const [step, setStep] = useState(0);
	const last = LOOP.length * LOOPS;
	useEffect(() => {
		if (reduced || step >= last) return undefined;
		const timer = window.setTimeout(
			() => setStep((current) => current + 1),
			LOOP[step % LOOP.length].ms
		);
		return () => window.clearTimeout(timer);
	}, [last, reduced, step]);
	return reduced || step >= last ? 'still' : LOOP[step % LOOP.length].phase;
};

const noop = () => undefined;

interface CaseHandoverSearchHelpProps {
	scope: CaseHandoverSearchScope;
}

/**
 * ADR-024 #6 (#2716): the right pane before the first case is chosen in the
 * case-handover search. It says what to do — worded for the cases of the
 * counselling centre or of the picked person — and shows the real select
 * split button doing it: tick "Fall auswählen", then the chevron's
 * "Alle Fälle von …". The demo is an illustration only: hidden from
 * assistive technology and inert, so it takes no focus and no clicks; the
 * sentence above it says the same in words.
 */
export const CaseHandoverSearchHelp = ({
	scope
}: CaseHandoverSearchHelpProps) => {
	const { t: translate } = useTranslation();
	const phase = useDemoPhase();
	const checked = phase !== 'rest';
	const menuShown = phase === 'menu' || phase === 'still';
	const title =
		scope.kind === 'person'
			? translate('caseHandover.searchHelp.titlePerson', {
					name: scope.names.join(', ')
				})
			: translate('caseHandover.searchHelp.titleAgency');
	const menuItems: CaseHandoverMenuItem[] = [
		scope.kind === 'person'
			? {
					key: 'selectAllOf',
					title: translate('caseHandover.batch.menu.selectAllOf', {
						name: scope.names[0]
					}),
					description: translate(
						scope.role === 'counsellor'
							? 'caseHandover.batch.menu.counsellorRole'
							: 'caseHandover.batch.menu.askerRole'
					),
					onSelect: noop
				}
			: {
					key: 'selectAllOf',
					title: translate('caseHandover.searchHelp.demoAllOfPerson'),
					onSelect: noop
				},
		{
			key: 'clearSelection',
			title: translate('caseHandover.batch.clearSelection'),
			onSelect: noop
		}
	];

	return (
		<section
			className="caseHandoverSearchHelp"
			aria-label={title}
			data-cy="case-handover-search-help"
		>
			<EmptyState
				className="caseHandoverSearchHelp__emptyState"
				headline={title}
				illustration={
					<div
						className="caseHandoverSearchHelp__demo"
						aria-hidden="true"
						inert
						data-cy="case-handover-search-help-demo"
						data-phase={phase}
					>
						<CaseHandoverActionButton
							size="xsmall"
							batchMode
							state="requestAccess"
							selected={checked}
							labels={{
								requestAccess: translate(
									'caseHandover.list.requestAccess'
								),
								awaitingApproval: translate(
									'caseHandover.list.awaitingApproval'
								),
								accessGranted: translate(
									'caseHandover.list.accessGranted'
								),
								accessDenied: translate(
									'caseHandover.list.accessDenied'
								),
								selectCase: translate(
									'caseHandover.batch.selectCase'
								),
								menuLabel: translate('caseHandover.menu.label')
							}}
							onToggleSelect={noop}
							batchMenuItems={menuItems}
						/>
						{/* The options the chevron opens, drawn in place with
						    the menu's own classes (the real menu is portalled
						    and would leave the illustration). */}
						<div
							className={clsx(
								'sessionsListItem__handoverActionMenu',
								'sessionsListItem__handoverActionMenu--illustration',
								menuShown &&
									'sessionsListItem__handoverActionMenu--shown'
							)}
							data-cy="case-handover-search-help-menu"
						>
							{menuItems.map((item) => (
								<div
									key={item.key}
									className="sessionsListItem__handoverActionMenuItem"
								>
									<span className="sessionsListItem__handoverActionMenuItemText">
										<span className="sessionsListItem__handoverActionMenuItemTitle">
											{item.title}
										</span>
										{item.description && (
											<span className="sessionsListItem__handoverActionMenuItemDescription">
												{item.description}
											</span>
										)}
									</span>
								</div>
							))}
						</div>
					</div>
				}
			>
				<p className="caseHandoverSearchHelp__body">
					{translate('caseHandover.searchHelp.body')}
				</p>
			</EmptyState>
		</section>
	);
};
