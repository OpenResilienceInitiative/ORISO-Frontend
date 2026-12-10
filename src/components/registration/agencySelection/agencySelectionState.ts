import { REGISTRATION_DATA_VALIDATION } from '../registrationDataValidation';

interface OfferedAgency {
	id: number;
	external?: boolean;
}

export interface AgencySelectionState<A> {
	agency: A | undefined;
	nextDisabled: boolean;
}

/** Whether the list offers the chosen centre; a centre a re-match dropped is no choice. */
export const isAgencyOffered = (
	agency: OfferedAgency | undefined,
	offered: readonly OfferedAgency[] | undefined
) => Boolean(agency && offered?.some(({ id }) => id === agency.id));

/**
 * The centre that counts as chosen among `results`, and whether "Weiter" waits for a choice.
 * Undefined while the list is not there and nothing valid is chosen: nothing changes then.
 */
export const agencySelectionState = <A extends OfferedAgency>(
	selected: A | undefined,
	results: readonly A[] | undefined
): AgencySelectionState<A> | undefined => {
	if (!results) {
		return REGISTRATION_DATA_VALIDATION.agencyId.validation(
			selected?.id?.toString()
		)
			? { agency: selected, nextDisabled: false }
			: undefined;
	}
	if (results.every(({ external }) => external)) {
		return { agency: undefined, nextDisabled: true };
	}
	if (results.length === 1) {
		return { agency: results[0], nextDisabled: false };
	}
	return isAgencyOffered(selected, results)
		? { agency: selected, nextDisabled: false }
		: { agency: undefined, nextDisabled: true };
};
