import * as React from 'react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
	apiExtendCaseHandoverCoAccess,
	apiGetCaseHandoverStatus,
	CaseHandoverStatus
} from '../../api/apiCaseHandover';
import { formatAbsoluteTime } from '../notificationsCenter/timelineTime';
import { ReadOnlyComposerNotice } from './ReadOnlyComposerNotice';

/**
 * #200: takes the composer's place for a read-only co-access viewer.
 * FE#2494: also for a colleague reading a case in a Teamberatung centre
 * (`ownerName` set); that access does not expire and cannot be extended.
 */
export const CaseHandoverReadOnlyNotice = ({
	expiresAt,
	sessionId,
	canExtend,
	onStatusChange,
	ownerName,
	takeoverPending,
	takeoverFailed
}: {
	/** Teamberatung: the counsellor who owns the case and writes in it. */
	ownerName?: string;
	/** Teamberatung: this colleague asked to take the case over (FE#2494 *4). */
	takeoverPending?: boolean;
	/** Teamberatung: the takeover request just failed. */
	takeoverFailed?: boolean;
	expiresAt?: string;
	sessionId?: number;
	/** The server lets this viewer extend their co-access right now. */
	canExtend?: boolean;
	onStatusChange?: (status: CaseHandoverStatus) => void;
}) => {
	const { t: translate, i18n } = useTranslation();
	const [extending, setExtending] = useState(false);
	// i18next tags like `de@informal` are not BCP-47; Intl throws on them.
	const until = expiresAt
		? formatAbsoluteTime(expiresAt, (i18n.language || 'de').split('@')[0])
		: '';

	const extend = () => {
		if (!sessionId || !onStatusChange) {
			return;
		}
		setExtending(true);
		apiExtendCaseHandoverCoAccess(sessionId)
			// Refused (it just expired) or failed: the current status closes the
			// curtain or hides the button.
			.catch(() => apiGetCaseHandoverStatus(sessionId))
			.then(onStatusChange)
			.catch(() => {})
			.finally(() => setExtending(false));
	};

	// FE#2494 *4: a failed request replaces "asked to take over".
	const takeoverFailedShown = Boolean(ownerName && takeoverFailed);
	const takeoverPendingShown = Boolean(
		ownerName && takeoverPending && !takeoverFailed
	);

	return (
		<ReadOnlyComposerNotice
			testId="case-handover-read-only-notice"
			message={
				ownerName
					? translate('caseHandover.readOnly.teamNotice', {
							name: ownerName
						})
					: until
						? translate('caseHandover.readOnly.noticeUntil', {
								until
							})
						: translate('caseHandover.readOnly.notice')
			}
			detail={
				takeoverFailedShown
					? translate('caseHandover.readOnly.teamTakeoverFailed')
					: takeoverPendingShown
						? translate('caseHandover.readOnly.teamTakeoverPending')
						: undefined
			}
			detailTestId={
				takeoverFailedShown
					? 'case-handover-team-takeover-failed'
					: 'case-handover-team-takeover-pending'
			}
			action={
				!ownerName && canExtend && sessionId && onStatusChange
					? {
							label: translate('caseHandover.readOnly.extend'),
							onClick: extend,
							busy: extending,
							testId: 'case-handover-extend'
						}
					: undefined
			}
		/>
	);
};
