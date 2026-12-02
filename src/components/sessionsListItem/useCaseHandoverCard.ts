import { useEffect } from 'react';
import type { TFunction } from 'i18next';
import type { CaseHandoverRowStatus } from '../../api/apiCaseHandover';
import {
	isCaseHandoverDenied,
	isCaseHandoverPending
} from '../session/caseHandoverHelpers';
import {
	caseHandoverPersonOf,
	type CaseHandoverPersonKind
} from '../sessionsList/caseHandoverSelectAll';
import type {
	CaseHandoverActionState,
	CaseHandoverMenuItem
} from './CaseHandoverActionButton';

type SessionLike = Parameters<typeof caseHandoverPersonOf>[0];

export interface UseCaseHandoverCardInput {
	/** The case may be handed over at all (candidate, access-controlled). */
	candidate: boolean;
	/** Current access status of this case for the viewer; null while unknown. */
	status: CaseHandoverRowStatus | null;
	loading: boolean;
	/** The list is in handover selection mode (search found candidates). */
	batchMode: boolean;
	session: SessionLike;
	sessionId?: number;
	translate: TFunction;
	onSelectable?: (sessionId: number, selectable: boolean) => void;
	onSelectAllOf?: (kind: CaseHandoverPersonKind) => void;
	onClearSelection?: () => void;
	onWithdraw?: (sessionId: number) => Promise<void>;
	onOpenCase: () => void;
}

export interface CaseHandoverCard {
	/** What the split button says: request, pending, granted or denied. */
	actionState: CaseHandoverActionState;
	/** A case the viewer may tick in selection mode. */
	selectable: boolean;
	/** The card shows a handover control at all. */
	showsAction: boolean;
	/** Selection mode: the control has its own row below the text. */
	inRow: boolean;
	/** Outside selection mode the control replaces the last-message line. */
	inPreview: boolean;
	/** The select button's options: all cases of this counsellor/asker, clear. */
	selectMenuItems: CaseHandoverMenuItem[];
	/** Pending: withdraw the own request. Granted: open the case. */
	statusMenuItems: CaseHandoverMenuItem[];
	/**
	 * Selection mode: who is who on a card whose messages stay hidden —
	 * "Ratsuchende:r · Berater:in: ‹Name›" (Frank, 2 Dec 2026). Built from the
	 * role words the menu already uses, so every language has them.
	 */
	peopleLine?: string;
}

/**
 * ADR-024: everything a session card needs to know about case handover in
 * one place — which state its split button shows, whether it can be ticked,
 * where the control sits, and what its menus offer. The card only renders
 * the result; the list owns the selection and the server calls.
 */
export const useCaseHandoverCard = ({
	candidate,
	status,
	loading,
	batchMode,
	session,
	sessionId,
	translate,
	onSelectable,
	onSelectAllOf,
	onClearSelection,
	onWithdraw,
	onOpenCase
}: UseCaseHandoverCardInput): CaseHandoverCard => {
	const pending = isCaseHandoverPending(status?.status);
	const actionState: CaseHandoverActionState = status?.canViewContent
		? 'accessGranted'
		: pending
			? 'awaitingApproval'
			: isCaseHandoverDenied(status?.status)
				? 'accessDenied'
				: 'requestAccess';
	const selectable =
		batchMode &&
		candidate &&
		!loading &&
		!status?.canViewContent &&
		!pending;
	const showsAction =
		candidate &&
		!loading &&
		(!status?.canViewContent || !!status?.hasRequest);
	const inRow = batchMode && showsAction;

	// The list keeps the set of tickable cases for "Alle Fälle von …".
	useEffect(() => {
		if (sessionId === undefined || !onSelectable) return undefined;
		onSelectable(sessionId, selectable);
		return () => onSelectable(sessionId, false);
	}, [sessionId, selectable, onSelectable]);

	const selectMenuItems: CaseHandoverMenuItem[] = [];
	const personItem = (kind: CaseHandoverPersonKind) => {
		const person = caseHandoverPersonOf(session, kind);
		if (!person) return;
		selectMenuItems.push({
			key:
				kind === 'counsellor'
					? 'selectAllOfCounsellor'
					: 'selectAllOfAsker',
			title: translate('caseHandover.batch.menu.selectAllOf', {
				name: person.name
			}),
			description: translate(
				kind === 'counsellor'
					? 'caseHandover.batch.menu.counsellorRole'
					: 'caseHandover.batch.menu.askerRole'
			),
			onSelect: () => onSelectAllOf?.(kind)
		});
	};
	personItem('counsellor');
	personItem('asker');
	selectMenuItems.push({
		key: 'clearSelection',
		title: translate('caseHandover.batch.clearSelection'),
		onSelect: () => onClearSelection?.()
	});

	const counsellor = caseHandoverPersonOf(session, 'counsellor');
	const askerRole = translate('caseHandover.batch.menu.askerRole');
	const peopleLine = !batchMode
		? undefined
		: counsellor
			? `${askerRole} · ${translate('caseHandover.batch.menu.counsellorRole')}: ${counsellor.name}`
			: askerRole;

	const statusMenuItems: CaseHandoverMenuItem[] = [];
	if (actionState === 'awaitingApproval' && sessionId !== undefined) {
		statusMenuItems.push({
			key: 'withdrawRequest',
			title: translate('caseHandover.list.withdrawRequest'),
			onSelect: () => {
				void onWithdraw?.(sessionId);
			}
		});
	}
	if (actionState === 'accessGranted') {
		statusMenuItems.push({
			key: 'openCase',
			title: translate('caseHandover.list.openCase'),
			onSelect: onOpenCase
		});
	}

	return {
		actionState,
		selectable,
		showsAction,
		inRow,
		inPreview: showsAction && !inRow,
		selectMenuItems,
		statusMenuItems,
		peopleLine
	};
};
