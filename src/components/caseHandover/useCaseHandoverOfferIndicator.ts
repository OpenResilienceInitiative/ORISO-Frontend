import { useCallback, useEffect, useRef, useState } from 'react';
import {
	apiGetCaseHandoverRecipients,
	apiGetCaseHandoverRequestStatus,
	apiGetCaseHandoverStatus,
	CaseHandoverStatus
} from '../../api/apiCaseHandover';
import { useCaseHandoverResolutionEvents } from './useCaseHandoverResolutionEvents';
import { isWithdrawableOfferStatus } from './useCaseHandoverOffer';

/** What the header pennant shows: an open offer, or one the colleague turned down. */
export type CaseHandoverOfferIndicatorKind = 'pending' | 'declined';

export interface CaseHandoverOfferIndicator {
	kind: CaseHandoverOfferIndicatorKind;
	requestId: number;
	status: CaseHandoverStatus['status'];
	recipientName?: string;
}

const kindOf = (
	status?: CaseHandoverStatus | null
): CaseHandoverOfferIndicatorKind | null => {
	if (!status?.requestId) return null;
	if (isWithdrawableOfferStatus(status.status)) return 'pending';
	if (status.status === 'RECIPIENT_DECLINED') return 'declined';
	return null;
};

interface UseCaseHandoverOfferIndicatorProps {
	sessionId?: number;
	actorId?: string;
	/** Only the case owner (a counsellor) reads it; the advice seeker never does. */
	enabled: boolean;
	/** The "Beratung übergeben" dialog is open: it owns the offer meanwhile. */
	dialogOpen: boolean;
	/** The offer as the dialog last saw it (submit, refresh, withdraw). */
	dialogOfferStatus?: CaseHandoverStatus;
}

/**
 * The owner's open colleague offer for the active case, for the header
 * pennant (Frank, 2026-12-01: after "Übergabe anbieten" nothing showed that
 * an offer was waiting).
 *
 * The server already returns the open offer on the owner's own status
 * (`openOffer`); before this the client read it only when the dialog opened.
 * It is re-read when the case changes, when the dialog closes, when a
 * resolution event for the offer arrives and when the window gets focus.
 * When an offer the pennant showed disappears, the request itself is read
 * once to tell "declined" (worth showing) from "withdrawn" or "granted".
 */
export const useCaseHandoverOfferIndicator = ({
	sessionId,
	actorId,
	enabled,
	dialogOpen,
	dialogOfferStatus
}: UseCaseHandoverOfferIndicatorProps) => {
	const [indicator, setIndicator] = useState<CaseHandoverOfferIndicator>();
	const indicatorRef = useRef<CaseHandoverOfferIndicator | undefined>(
		undefined
	);
	const namesRef = useRef(new Map<string, string>());
	const readSequenceRef = useRef(0);
	const active = Boolean(enabled && sessionId && actorId);

	const show = useCallback((next?: CaseHandoverOfferIndicator) => {
		indicatorRef.current = next;
		setIndicator(next);
	}, []);

	const withName = useCallback(
		async (
			status: CaseHandoverStatus,
			kind: CaseHandoverOfferIndicatorKind,
			sequence: number
		) => {
			const base: CaseHandoverOfferIndicator = {
				kind,
				// kindOf() already rejected statuses without a request id.
				requestId: status.requestId ?? 0,
				status: status.status
			};
			const recipientId = status.recipientConsultantId;
			if (!recipientId || !sessionId) return base;
			const known = namesRef.current.get(recipientId);
			if (known) return { ...base, recipientName: known };
			try {
				const people = await apiGetCaseHandoverRecipients(sessionId);
				(people || []).forEach((person) => {
					if (person.displayName)
						namesRef.current.set(
							person.consultantId,
							person.displayName
						);
				});
			} catch {
				// The pennant still works without the name; the tooltip says less.
			}
			if (sequence !== readSequenceRef.current) return null;
			return {
				...base,
				recipientName: namesRef.current.get(recipientId)
			};
		},
		[sessionId]
	);

	const read = useCallback(async () => {
		if (!active || !sessionId) return;
		const sequence = ++readSequenceRef.current;
		try {
			const status = await apiGetCaseHandoverStatus(sessionId);
			if (sequence !== readSequenceRef.current) return;
			if (status?.sessionId !== sessionId) return;
			const open = status.openOffer;
			const openKind = kindOf(open);
			if (open && openKind) {
				const next = await withName(open, openKind, sequence);
				if (next !== null && sequence === readSequenceRef.current)
					show(next);
				return;
			}
			const previous = indicatorRef.current;
			if (previous?.kind === 'pending') {
				// The offer we showed is no longer open: find out how it ended.
				const ended = await apiGetCaseHandoverRequestStatus(
					sessionId,
					previous.requestId
				);
				if (sequence !== readSequenceRef.current) return;
				show(
					kindOf(ended) === 'declined'
						? {
								...previous,
								kind: 'declined',
								status: ended.status
							}
						: undefined
				);
				return;
			}
			if (previous?.kind !== 'declined') show(undefined);
		} catch {
			// Keep what is shown; the next trigger reads again.
		}
	}, [active, sessionId, show, withName]);

	// A new case (or actor) starts empty and reads once.
	useEffect(() => {
		readSequenceRef.current += 1;
		show(undefined);
		if (active) void read();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [active, sessionId, actorId]);

	// The dialog's own answers are newer than anything read before them.
	useEffect(() => {
		if (!dialogOfferStatus || dialogOfferStatus.sessionId !== sessionId)
			return;
		readSequenceRef.current += 1;
		const kind = kindOf(dialogOfferStatus);
		if (!kind) {
			show(undefined);
			return;
		}
		const sequence = readSequenceRef.current;
		const adopt = async () => {
			const next = await withName(dialogOfferStatus, kind, sequence);
			if (next !== null && sequence === readSequenceRef.current)
				show(next);
		};
		void adopt();
	}, [dialogOfferStatus, sessionId, show, withName]);

	// Closing the dialog re-reads: the counsellor may have acted in it.
	const wasOpenRef = useRef(dialogOpen);
	useEffect(() => {
		if (wasOpenRef.current && !dialogOpen) void read();
		wasOpenRef.current = dialogOpen;
	}, [dialogOpen, read]);

	const pendingRequestId =
		indicator?.kind === 'pending' ? indicator.requestId : undefined;

	useEffect(() => {
		if (!pendingRequestId) return;
		const refresh = () => void read();
		window.addEventListener('focus', refresh);
		return () => window.removeEventListener('focus', refresh);
	}, [pendingRequestId, read]);

	const handleResolution = useCallback(() => void read(), [read]);
	useCaseHandoverResolutionEvents({
		actorId: actorId || '',
		sessionId,
		requestId: pendingRequestId,
		enabled: Boolean(active && pendingRequestId && !dialogOpen),
		onResolution: handleResolution
	});

	const dismiss = useCallback(() => show(undefined), [show]);

	return { indicator: active ? indicator : undefined, dismiss };
};
