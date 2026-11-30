import * as React from 'react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
	apiExtendCaseHandoverCoAccess,
	apiGetCaseHandoverStatus,
	CaseHandoverStatus
} from '../../api/apiCaseHandover';
import { formatAbsoluteTime } from '../notificationsCenter/timelineTime';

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

	return (
		<div className="session__pseudonymActionBarSlot">
			<div
				className="session__readOnlyNote"
				role="status"
				data-cy="case-handover-read-only-notice"
			>
				{ownerName
					? translate('caseHandover.readOnly.teamNotice', {
							name: ownerName
						})
					: until
						? translate('caseHandover.readOnly.noticeUntil', {
								until
							})
						: translate('caseHandover.readOnly.notice')}
				{ownerName && takeoverPending && (
					<span
						className="session__readOnlyNoteDetail"
						data-cy="case-handover-team-takeover-pending"
					>
						{' '}
						{translate('caseHandover.readOnly.teamTakeoverPending')}
					</span>
				)}
				{ownerName && takeoverFailed && (
					<span
						className="session__readOnlyNoteDetail"
						role="alert"
						data-cy="case-handover-team-takeover-failed"
					>
						{' '}
						{translate('caseHandover.readOnly.teamTakeoverFailed')}
					</span>
				)}
			</div>
			{!ownerName && canExtend && sessionId && onStatusChange && (
				<button
					type="button"
					className="session__readOnlyExtend"
					onClick={extend}
					disabled={extending}
					data-cy="case-handover-extend"
				>
					{translate('caseHandover.readOnly.extend')}
				</button>
			)}
		</div>
	);
};
