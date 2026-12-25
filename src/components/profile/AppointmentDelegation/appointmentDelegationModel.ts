import type { OrisoPersonOption } from '../../form/OrisoPersonSelect';

/**
 * #2712 (ADR-023): who may cancel or re-propose my appointments when I drop
 * out. One rule per counselling centre; the default is the whole centre.
 *
 * - `agency`: every colleague of the centre, minus `excludedIds`.
 * - `selected`: only the colleagues in `selectedIds`.
 *
 * Both lists are kept when the mode changes, so switching back and forth
 * never throws away what the counsellor picked.
 */
export type AppointmentDelegationMode = 'agency' | 'selected';

export const APPOINTMENT_DELEGATION_MODES: readonly AppointmentDelegationMode[] =
	['agency', 'selected'];

export interface AppointmentDelegationRule {
	mode: AppointmentDelegationMode;
	excludedIds: string[];
	selectedIds: string[];
}

/** One counselling centre the counsellor belongs to, with her colleagues. */
export interface AppointmentDelegationCentre {
	id: string;
	name: string;
	/** Colleagues of this centre, without the counsellor herself. */
	colleagues: OrisoPersonOption[];
}

/** Rules per centre id; a centre without an entry uses the default. */
export type AppointmentDelegationValue = Record<
	string,
	AppointmentDelegationRule
>;

/** Never mutated: every helper below returns a new rule. */
export const DEFAULT_APPOINTMENT_DELEGATION_RULE: AppointmentDelegationRule = {
	mode: 'agency',
	excludedIds: [],
	selectedIds: []
};

/** From this many colleagues on, the exception list gets a search field. */
export const COLLEAGUE_SEARCH_THRESHOLD = 8;

export const ruleForCentre = (
	value: AppointmentDelegationValue | undefined,
	centreId: string
): AppointmentDelegationRule =>
	value?.[centreId] ?? DEFAULT_APPOINTMENT_DELEGATION_RULE;

export const withMode = (
	rule: AppointmentDelegationRule,
	mode: AppointmentDelegationMode
): AppointmentDelegationRule => ({ ...rule, mode });

/** Whole-centre mode: take a colleague out, or let her back in. */
export const toggleException = (
	rule: AppointmentDelegationRule,
	id: string
): AppointmentDelegationRule => ({
	...rule,
	excludedIds: rule.excludedIds.includes(id)
		? rule.excludedIds.filter((excluded) => excluded !== id)
		: [...rule.excludedIds, id]
});

/** Selected-people mode: add a colleague once; adding twice is a no-op. */
export const addSelected = (
	rule: AppointmentDelegationRule,
	id: string
): AppointmentDelegationRule =>
	!id || rule.selectedIds.includes(id)
		? rule
		: { ...rule, selectedIds: [...rule.selectedIds, id] };

export const removeSelected = (
	rule: AppointmentDelegationRule,
	id: string
): AppointmentDelegationRule => ({
	...rule,
	selectedIds: rule.selectedIds.filter((selected) => selected !== id)
});

/**
 * The colleagues who may manage the appointments under this rule, in the
 * centre's order. Ids of people who left the centre are ignored.
 */
export const delegatesFor = (
	rule: AppointmentDelegationRule,
	colleagues: OrisoPersonOption[]
): OrisoPersonOption[] =>
	rule.mode === 'agency'
		? colleagues.filter(
				(colleague) => !rule.excludedIds.includes(colleague.id)
			)
		: colleagues.filter((colleague) =>
				rule.selectedIds.includes(colleague.id)
			);
