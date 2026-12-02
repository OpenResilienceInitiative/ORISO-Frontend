import * as React from 'react';
import archiveAnimation from '../../resources/animations/emptyStates/archive.json';
import conversationHistoryAnimation from '../../resources/animations/emptyStates/conversation_history.json';
import conversationNothingToDoAnimation from '../../resources/animations/emptyStates/conversation_nothing_to_do.json';
import inquiryAnimation from '../../resources/animations/emptyStates/inquiry_json.json';
import noConversationsAnimation from '../../resources/animations/emptyStates/no_conversations.json';
import { EmptyStateAnimation } from './EmptyStateAnimation';
import './emptyState.styles';

export type EmptyStateVariant =
	| 'archive'
	| 'conversation-history'
	| 'conversation-nothing-to-do'
	| 'inquiry'
	| 'no-conversations';

const animationByVariant: Record<EmptyStateVariant, Record<string, any>> = {
	'archive': archiveAnimation,
	'conversation-history': conversationHistoryAnimation,
	'conversation-nothing-to-do': conversationNothingToDoAnimation,
	'inquiry': inquiryAnimation,
	'no-conversations': noConversationsAnimation
};

type EmptyStateProps = {
	headline: string;
	className?: string;
	/** Below the headline: an explanation or a way on. */
	children?: React.ReactNode;
} & (
	| { variant: EmptyStateVariant; illustration?: never }
	| {
			variant?: never;
			/**
			 * Stands in for the variant's animation, e.g. a live demo of the
			 * control the pane explains (#2716). The caller hides it from
			 * assistive technology when it is decorative.
			 */
			illustration: React.ReactNode;
	  }
);

export const EmptyState = ({
	headline,
	variant,
	illustration,
	className = '',
	children
}: EmptyStateProps) => {
	const kind = variant ?? 'illustration';
	return (
		<div
			aria-live="polite"
			className={`emptyState emptyState--${kind} ${className}`.trim()}
			data-cy="empty-state"
			data-empty-state={kind}
		>
			{variant ? (
				<EmptyStateAnimation
					animationData={animationByVariant[variant]}
					variant={variant}
				/>
			) : (
				<div className="emptyState__illustration">{illustration}</div>
			)}
			<p className="emptyState__headline">{headline}</p>
			{children}
		</div>
	);
};
