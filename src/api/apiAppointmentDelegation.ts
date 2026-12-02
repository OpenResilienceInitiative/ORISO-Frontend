import { endpoints } from '../resources/scripts/endpoints';
import { fetchData, FETCH_ERRORS, FETCH_METHODS } from './fetchData';
import type {
	AppointmentDelegationMode,
	AppointmentDelegationRule,
	AppointmentDelegationValue
} from '../components/profile/AppointmentDelegation/appointmentDelegationModel';

/**
 * #2712 (ADR-023) "Termine verwalten lassen": who may cancel or re-propose
 * the signed-in counsellor's appointments. Proposed UserService contract
 * (not implemented there yet, so the tile is behind
 * `releaseToggles.enableAppointmentDelegation`):
 *
 *   GET /service/users/consultants/appointment-delegation
 *     200 { rules: WireRule[] } | 204 = nothing stored (every centre: whole centre)
 *   PUT /service/users/consultants/appointment-delegation
 *     body { rules: WireRule[] } — replaces all rules of the caller; 200/204
 *
 * WireRule = { agencyId: number, mode: 'AGENCY' | 'SELECTED',
 *   excludedConsultantIds: string[], selectedConsultantIds: string[] }
 */
type WireMode = 'AGENCY' | 'SELECTED';

interface WireRule {
	agencyId: number | string;
	mode: WireMode;
	excludedConsultantIds: string[];
	selectedConsultantIds: string[];
}

interface WireBody {
	rules?: WireRule[];
}

const FROM_WIRE: Record<WireMode, AppointmentDelegationMode> = {
	AGENCY: 'agency',
	SELECTED: 'selected'
};

const isIdList = (list: string[]): boolean =>
	Array.isArray(list) && list.every((id) => id === String(id));

const parseRule = (rule: WireRule): [string, AppointmentDelegationRule] => {
	const mode = Object.hasOwn(FROM_WIRE, rule?.mode)
		? FROM_WIRE[rule.mode]
		: null;
	if (
		!mode ||
		!isIdList(rule.excludedConsultantIds) ||
		!isIdList(rule.selectedConsultantIds)
	) {
		throw new Error('appointment-delegation: unexpected rule');
	}
	return [
		String(rule.agencyId),
		{
			mode,
			excludedIds: rule.excludedConsultantIds,
			selectedIds: rule.selectedConsultantIds
		}
	];
};

export const apiGetAppointmentDelegation =
	async (): Promise<AppointmentDelegationValue> => {
		const response: WireBody | undefined = await fetchData({
			url: endpoints.appointmentDelegation,
			method: FETCH_METHODS.GET,
			responseHandling: [FETCH_ERRORS.CATCH_ALL]
		});
		// 204 resolves as `{}` in fetchData: nothing stored yet.
		if (response?.rules === undefined) return {};
		if (!Array.isArray(response.rules)) {
			throw new Error('appointment-delegation: unexpected response');
		}
		return Object.fromEntries(response.rules.map(parseRule));
	};

export const apiPutAppointmentDelegation = async (
	value: AppointmentDelegationValue
): Promise<void> => {
	await fetchData({
		url: endpoints.appointmentDelegation,
		method: FETCH_METHODS.PUT,
		bodyData: JSON.stringify({
			rules: Object.entries(value).map(
				([agencyId, rule]): WireRule => ({
					agencyId: Number(agencyId),
					mode: rule.mode === 'agency' ? 'AGENCY' : 'SELECTED',
					excludedConsultantIds: rule.excludedIds,
					selectedConsultantIds: rule.selectedIds
				})
			)
		}),
		responseHandling: [FETCH_ERRORS.CATCH_ALL]
	});
};
