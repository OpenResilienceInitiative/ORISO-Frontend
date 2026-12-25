import * as React from 'react';
import { M3Dialog } from '../m3Dialog/M3Dialog';

interface CaseHandoverReasonFullScreenProps {
	open: boolean;
	/** Already translated, e.g. `caseHandover.batch.title`. */
	title: string;
	/** Accessible name of the ✕, e.g. `app.close`. */
	closeLabel: string;
	onClose: () => void;
	/** The reason step: the same `CaseHandoverCurtainView` the right pane shows. */
	children: React.ReactNode;
}

/**
 * ADR-024 #7 Circle Select on a phone: there is no right pane beside the
 * list, so the search field's handover circle opens the reason step full
 * screen. It holds the same reason step as the right pane — no second
 * reason UI. Closing keeps the selection; the circle opens it again.
 */
export const CaseHandoverReasonFullScreen = ({
	open,
	title,
	closeLabel,
	onClose,
	children
}: CaseHandoverReasonFullScreenProps) => (
	<M3Dialog
		open={open}
		fullScreen
		title={title}
		closeLabel={closeLabel}
		onClose={onClose}
		showDivider={false}
		className="caseHandoverReasonFullScreen"
		data-testid="case-handover-reason-full-screen"
	>
		{children}
	</M3Dialog>
);
