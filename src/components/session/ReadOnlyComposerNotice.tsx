import * as React from 'react';

export interface ReadOnlyComposerAction {
	/** Already translated. */
	label: string;
	onClick: () => void;
	busy?: boolean;
	testId: string;
}

export interface ReadOnlyComposerNoticeProps {
	/** Already translated: why nobody writes here. */
	message: React.ReactNode;
	/** Already translated: a second sentence after the message. */
	detail?: React.ReactNode;
	detailTestId?: string;
	/** One optional action under the message, such as extend or undo. */
	action?: ReadOnlyComposerAction;
	testId: string;
}

/**
 * Takes the composer's place in a chat that is read-only for this viewer:
 * a case-handover co-access (#200, FE#2494), a chat waiting for its deletion
 * or one whose guest access expired (FE#2974). An <output> is a status: a screen reader hears the
 * message when it appears.
 */
export const ReadOnlyComposerNotice = ({
	message,
	detail,
	detailTestId,
	action,
	testId
}: ReadOnlyComposerNoticeProps) => (
	<div className="session__pseudonymActionBarSlot">
		<output className="session__readOnlyNote" data-cy={testId}>
			{message}
			{detail && (
				<span
					className="session__readOnlyNoteDetail"
					data-cy={detailTestId}
				>
					{' '}
					{detail}
				</span>
			)}
		</output>
		{action && (
			<button
				type="button"
				className="session__readOnlyExtend"
				onClick={action.onClick}
				disabled={action.busy}
				aria-busy={action.busy}
				data-cy={action.testId}
			>
				{action.label}
			</button>
		)}
	</div>
);
