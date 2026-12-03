import * as React from 'react';
import archiveAnimation from '../../resources/animations/emptyStates/archive.json';
import conversationHistoryAnimation from '../../resources/animations/emptyStates/conversation_history.json';
import conversationNothingToDoAnimation from '../../resources/animations/emptyStates/conversation_nothing_to_do.json';
import inquiryAnimation from '../../resources/animations/emptyStates/inquiry_json.json';
import noConversationsAnimation from '../../resources/animations/emptyStates/no_conversations.json';
import caseHandoverAnimation from '../../resources/animations/caseHandover/select_cases.json';
import caseHandoverSeveralCasesAnimation from '../../resources/animations/caseHandover/tip_several_cases.json';
import caseHandoverAllOfPersonAnimation from '../../resources/animations/caseHandover/tip_all_of_person.json';
import caseHandoverCircleCountAnimation from '../../resources/animations/caseHandover/tip_circle_count.json';
import caseHandoverMarkNameAnimation from '../../resources/animations/caseHandover/tip_mark_name.json';
import { EmptyStateAnimation } from './EmptyStateAnimation';
import './emptyState.styles';

export type EmptyStateVariant =
	| 'archive'
	| 'case-handover'
	| 'case-handover-several-cases'
	| 'case-handover-all-of-person'
	| 'case-handover-circle-count'
	| 'case-handover-mark-name'
	| 'conversation-history'
	| 'conversation-nothing-to-do'
	| 'inquiry'
	| 'no-conversations';

const animationByVariant: Record<EmptyStateVariant, Record<string, any>> = {
	'archive': archiveAnimation,
	// #2716: before the first case of a handover search is chosen.
	'case-handover': caseHandoverAnimation,
	// …and on later visits, one tip each (#2716).
	'case-handover-several-cases': caseHandoverSeveralCasesAnimation,
	'case-handover-all-of-person': caseHandoverAllOfPersonAnimation,
	'case-handover-circle-count': caseHandoverCircleCountAnimation,
	// #2718: marking a name on a found card refines the search.
	'case-handover-mark-name': caseHandoverMarkNameAnimation,
	'conversation-history': conversationHistoryAnimation,
	'conversation-nothing-to-do': conversationNothingToDoAnimation,
	'inquiry': inquiryAnimation,
	'no-conversations': noConversationsAnimation
};

interface EmptyStateProps {
	headline: string;
	variant: EmptyStateVariant;
	className?: string;
	/** Below the headline: an explanation or a way on. */
	children?: React.ReactNode;
}

export const EmptyState = ({
	headline,
	variant,
	className = '',
	children
}: EmptyStateProps) => (
	<div
		aria-live="polite"
		className={`emptyState emptyState--${variant} ${className}`.trim()}
		data-cy="empty-state"
		data-empty-state={variant}
	>
		<EmptyStateAnimation
			animationData={animationByVariant[variant]}
			variant={variant}
		/>
		<p className="emptyState__headline">{headline}</p>
		{children}
	</div>
);
