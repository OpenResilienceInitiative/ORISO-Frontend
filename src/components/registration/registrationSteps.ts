import { ComponentType, Dispatch, SetStateAction } from 'react';
import { ConsultingTypeInterface } from '../../globalState/interfaces';
import { RegistrationData } from '../../globalState';
import { AgeInput } from './demographicInput/AgeInput';
import { StateInput } from './demographicInput/StateInput';
export {
	getRegistrationValidationFields,
	toRegistrationValidationField
} from './registrationValidationFields';
export type { RegistrationStepFields } from './registrationValidationFields';

export type RegistrationStep = {
	component: ComponentType<{
		onChange: Dispatch<SetStateAction<Partial<RegistrationData>>>;
		onNextClick: () => void;
		nextStepUrl: string | null;
		prevStepUrl?: string | null;
		/* Only the account-data step reads these, and only when an invitation
		   link brought the person here. Every other step ignores them. */
		entry?: 'registration' | 'link';
		conversationType?: 'AGENCY_COUNSELLING' | 'SELF_HELP';
		temporary?: boolean;
	}>;
	name: string;
	mandatoryFields?: string[];
	condition?: (params: {
		agency?: unknown;
		topic?: unknown;
		zipcode?: string;
	}) => boolean;
};

export const getDemographicRegistrationSteps = (
	consultingType?: ConsultingTypeInterface | null
): RegistrationStep[] => {
	const mandatoryFields = consultingType?.registration?.mandatoryFields;
	const steps: RegistrationStep[] = [];

	if (mandatoryFields?.age) {
		steps.push({
			component: AgeInput,
			name: 'age',
			mandatoryFields: ['age']
		});
	}

	if (mandatoryFields?.state) {
		steps.push({
			component: StateInput,
			name: 'state',
			mandatoryFields: ['state']
		});
	}

	return steps;
};

export const mergeRegistrationSteps = (
	baseSteps: RegistrationStep[],
	consultingType?: ConsultingTypeInterface | null
): RegistrationStep[] => {
	const demographicSteps = getDemographicRegistrationSteps(consultingType);
	const accountDataIndex = baseSteps.findIndex(
		(step) => step.name === 'account-data'
	);

	if (accountDataIndex === -1 || demographicSteps.length === 0) {
		return baseSteps;
	}

	return [
		...baseSteps.slice(0, accountDataIndex),
		...demographicSteps,
		...baseSteps.slice(accountDataIndex)
	];
};

type ConsultantDirectLinkAgency = {
	topicIds?: number[];
};

type ConsultantDirectLink = {
	agencies?: ConsultantDirectLinkAgency[];
};

export const getConsultantDirectLinkTopicIds = (
	consultant?: ConsultantDirectLink | null,
	directLinkAgency?: { topicIds?: number[] } | null
): number[] => {
	const fromConsultantAgencies = consultant?.agencies?.length
		? [
				...new Set(
					consultant.agencies.flatMap(
						(agency) => agency.topicIds ?? []
					)
				)
			]
		: [];

	if (fromConsultantAgencies.length > 0) {
		return fromConsultantAgencies;
	}

	if (directLinkAgency?.topicIds?.length) {
		return [...new Set(directLinkAgency.topicIds)];
	}

	return [];
};

type DirectLinkAgencyTopics = {
	id?: number;
	topicIds?: number[] | null;
};

/**
 * The one topic of the agency an `aid` link names, or `null` when it has none
 * or several. Reads `topicIds` only, as `agencyExcludesTopic` does.
 */
export const getDirectLinkAgencySingleTopicId = (
	agency?: DirectLinkAgencyTopics | null
): number | null => {
	const ids = Array.from(new Set(agency?.topicIds ?? []));
	return ids.length === 1 ? ids[0] : null;
};

/**
 * The topic an `aid` link forces (FE#2926): its agency has exactly one. Not
 * on a counsellor (`cid`) or topic (`tid`) link, which decide themselves,
 * except on a group invite (`gcid`), whose agency's one topic is the group's.
 * The person cannot pick another, so the topic chip offers no ✕.
 */
export const getLinkForcedTopicId = ({
	agency,
	consultant,
	topic,
	isGroupInvite
}: {
	agency?: DirectLinkAgencyTopics | null;
	consultant?: unknown;
	topic?: unknown;
	isGroupInvite?: boolean;
}): number | null => {
	if (!agency || (!isGroupInvite && (consultant || topic))) {
		return null;
	}
	return getDirectLinkAgencySingleTopicId(agency);
};

/**
 * The placeholder of a registration without a postcode of its own. It is
 * never a real postcode. UserService used to read it as an anonymous Live
 * Chat guest; since ORISO-UserService#1050 only the request's
 * `anonymousStyle` field says that.
 */
const GUEST_POSTCODE = '00000';

const isRealPostcode = (value?: string | null): value is string =>
	typeof value === 'string' &&
	/^[0-9]{5}$/.test(value) &&
	value !== GUEST_POSTCODE;

/**
 * The postcode a registration through a direct agency (`aid`) or counsellor
 * (`cid`) link is sent with, since those links skip the postcode step.
 *
 * It used to be the placeholder `00000`, which made every such registration an
 * anonymous guest to UserService: no privacy confirmation, and an enquiry no
 * counsellor could see (Dev, case 263, 23 Nov 2026). The order is the URL's own
 * postcode, then the linked agency's, then any of the counsellor's agencies.
 * With none of them the result is `undefined` and the person is asked.
 */
export const resolveDirectLinkZipcode = (params: {
	urlZipcode?: string | null;
	directLinkAgency?: { postcode?: string | null } | null;
	consultantAgencies?: { postcode?: string | null }[] | null;
}): string | undefined => {
	if (params.urlZipcode) {
		return params.urlZipcode;
	}
	return [params.directLinkAgency, ...(params.consultantAgencies ?? [])]
		.map((agency) => agency?.postcode)
		.find(isRealPostcode);
};

export type RegistrationStepFilterParams = {
	preselectedConsultantId?: string | null;
	preselectedConsultant?: ConsultantDirectLink | null;
	preselectedTopic?: unknown;
	directLinkAgency?: DirectLinkAgencyTopics | null;
	directLinkZipcode?: string;
	/** The topic chosen so far (registrationData.mainTopic). */
	selectedTopicId?: number;
};

export const filterRegistrationStepsForDirectLink = (
	steps: RegistrationStep[],
	params: RegistrationStepFilterParams
): RegistrationStep[] => {
	const isConsultantDirectLink = Boolean(
		params.preselectedConsultantId && params.preselectedConsultant
	);

	return steps.filter((step) => {
		if (isConsultantDirectLink) {
			// The postcode step goes only once a postcode is known: the
			// condition below drops it then, and keeps it when the
			// counsellor's agencies have none (see resolveDirectLinkZipcode).
			if (step.name === 'agency-selection') {
				return false;
			}

			const consultantTopicIds = getConsultantDirectLinkTopicIds(
				params.preselectedConsultant,
				params.directLinkAgency
			);

			if (
				step.name === 'topic-selection' &&
				(params.preselectedTopic || consultantTopicIds.length === 1)
			) {
				return false;
			}
		}

		/* Frank, 11 Dec 2026 (FE#2926): an agency link with exactly one topic
		   skips "Thema wählen" — but only once that topic is the chosen one,
		   so the request still carries its mainTopicId. Until then (or if it
		   cannot be loaded) the step stays and shows that one topic. */
		if (
			!isConsultantDirectLink &&
			step.name === 'topic-selection' &&
			params.selectedTopicId != null
		) {
			const agencyTopicId = getDirectLinkAgencySingleTopicId(
				params.directLinkAgency
			);
			if (
				agencyTopicId != null &&
				agencyTopicId === params.selectedTopicId
			) {
				return false;
			}
		}

		return !step.condition?.({
			agency: params.directLinkAgency,
			topic: params.preselectedTopic,
			zipcode: params.directLinkZipcode
		});
	});
};

/**
 * Where "Zurück" leads: the step before, and from the first step back to the
 * login the person came from (Frank, 1 Dec 2026).
 */
export const getPreviousStepUrl = (
	steps: readonly { name: string }[],
	currentIndex: number,
	makeStepUrl: (name: string) => string,
	loginUrl: string
): string =>
	currentIndex <= 0
		? loginUrl
		: makeStepUrl(steps[currentIndex - 1]?.name || 'topic-selection');
