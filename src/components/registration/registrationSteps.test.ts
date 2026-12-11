// @vitest-environment oriso-jsdom
import { describe, expect, it, vi } from 'vite-plus/test';
import {
	filterRegistrationStepsForDirectLink,
	resolveDirectLinkZipcode,
	getConsultantDirectLinkTopicIds,
	getDirectLinkAgencySingleTopicId,
	getLinkForcedTopicId,
	RegistrationStep,
	getPreviousStepUrl
} from './registrationSteps';

// The step registry imports the real step components and the globalState
// barrel, whose import chains reach i18n, lottie and other browser-only
// module-scope side effects. This test only exercises the pure step-filter
// helpers, so stub those imports out (vi.mock is hoisted above the imports).
vi.mock('./demographicInput/AgeInput', () => ({ AgeInput: () => null }));
vi.mock('./demographicInput/StateInput', () => ({ StateInput: () => null }));
vi.mock('../../globalState', () => ({}));

const baseSteps: RegistrationStep[] = [
	{
		name: 'topic-selection',
		component: (() => null) as RegistrationStep['component'],
		mandatoryFields: ['mainTopic'],
		condition: ({ topic }) => !!topic
	},
	{
		name: 'zipcode',
		component: (() => null) as RegistrationStep['component'],
		mandatoryFields: ['zipcode'],
		condition: ({ zipcode }) => !!zipcode
	},
	{
		name: 'agency-selection',
		component: (() => null) as RegistrationStep['component'],
		mandatoryFields: ['agency'],
		condition: ({ agency }) => !!agency
	},
	{
		name: 'account-data',
		component: (() => null) as RegistrationStep['component'],
		mandatoryFields: ['username', 'password']
	}
];

describe('registrationSteps direct link helpers', () => {
	it('collects unique consultant topic ids from agencies', () => {
		expect(
			getConsultantDirectLinkTopicIds({
				agencies: [{ topicIds: [1, 2] }, { topicIds: [2, 3] }]
			})
		).toEqual([1, 2, 3]);
	});

	it('falls back to direct link agency topic ids', () => {
		expect(
			getConsultantDirectLinkTopicIds(
				{ agencies: [{ id: 1 }] },
				{ topicIds: [1] }
			)
		).toEqual([1]);
	});

	it('uses direct link agency topic ids when consultant agencies omit them', () => {
		const steps = filterRegistrationStepsForDirectLink(baseSteps, {
			preselectedConsultantId: 'changing-it',
			preselectedConsultant: {
				agencies: [{ id: 1 }]
			},
			directLinkAgency: { id: 1, topicIds: [1] },
			directLinkZipcode: '00000'
		});

		expect(steps.map((step) => step.name)).toEqual(['account-data']);
	});

	it('skips focus when consultant counseling center has only one topic', () => {
		const steps = filterRegistrationStepsForDirectLink(baseSteps, {
			preselectedConsultantId: 'changing-it',
			preselectedConsultant: {
				agencies: [{ topicIds: [1] }]
			},
			directLinkZipcode: '00000',
			directLinkAgency: { id: 1 }
		});

		expect(steps.map((step) => step.name)).toEqual(['account-data']);
	});

	it('keeps focus when consultant has multiple topics', () => {
		const steps = filterRegistrationStepsForDirectLink(baseSteps, {
			preselectedConsultantId: 'changing-it',
			preselectedConsultant: {
				agencies: [{ topicIds: [1, 2] }]
			},
			directLinkZipcode: '00000',
			directLinkAgency: { id: 1 }
		});

		expect(steps.map((step) => step.name)).toEqual([
			'topic-selection',
			'account-data'
		]);
	});

	it('skips topic selection when tid is preselected on consultant links', () => {
		const steps = filterRegistrationStepsForDirectLink(baseSteps, {
			preselectedConsultantId: 'changing-it',
			preselectedConsultant: {
				agencies: [{ topicIds: [1] }]
			},
			preselectedTopic: { id: 1 },
			directLinkZipcode: '00000',
			directLinkAgency: { id: 1 }
		});

		expect(steps.map((step) => step.name)).toEqual(['account-data']);
	});
});

/* Frank, 11 Dec 2026 (FE#2926): an `aid` link to an agency with exactly one
   topic skips "Thema wählen" — once that topic is the chosen one, so the
   request still carries its mainTopicId. */
describe('filterRegistrationStepsForDirectLink — agency link topic', () => {
	it('skips the topic step for an agency with one topic once it is chosen', () => {
		const steps = filterRegistrationStepsForDirectLink(baseSteps, {
			directLinkAgency: { id: 1, topicIds: [17] },
			directLinkZipcode: '10115',
			selectedTopicId: 17
		});

		expect(steps.map((step) => step.name)).toEqual(['account-data']);
	});

	it('keeps the topic step until the single topic is chosen', () => {
		const steps = filterRegistrationStepsForDirectLink(baseSteps, {
			directLinkAgency: { id: 1, topicIds: [17] },
			directLinkZipcode: '10115'
		});

		expect(steps.map((step) => step.name)).toEqual([
			'topic-selection',
			'account-data'
		]);
	});

	it('keeps the topic step for an agency with two topics', () => {
		const steps = filterRegistrationStepsForDirectLink(baseSteps, {
			directLinkAgency: { id: 1, topicIds: [17, 18] },
			directLinkZipcode: '10115',
			selectedTopicId: 17
		});

		expect(steps.map((step) => step.name)).toEqual([
			'topic-selection',
			'account-data'
		]);
	});

	it('keeps the topic step for an agency without topics', () => {
		const steps = filterRegistrationStepsForDirectLink(baseSteps, {
			directLinkAgency: { id: 1, topicIds: [] },
			directLinkZipcode: '10115'
		});

		expect(steps.map((step) => step.name)).toEqual([
			'topic-selection',
			'account-data'
		]);
	});
});

describe('getDirectLinkAgencySingleTopicId', () => {
	it('answers the one topic of the agency', () => {
		expect(getDirectLinkAgencySingleTopicId({ topicIds: [17, 17] })).toBe(
			17
		);
	});

	it('reads topicIds only, as agencyExcludesTopic does', () => {
		expect(
			getDirectLinkAgencySingleTopicId({
				departments: [{ topicId: 4 }]
			} as never)
		).toBeNull();
	});

	it('answers null for none or several topics', () => {
		expect(getDirectLinkAgencySingleTopicId({ topicIds: [] })).toBeNull();
		expect(
			getDirectLinkAgencySingleTopicId({ topicIds: [1, 2] })
		).toBeNull();
		expect(getDirectLinkAgencySingleTopicId(null)).toBeNull();
	});
});

describe('getLinkForcedTopicId', () => {
	const agency = { id: 1, topicIds: [17] };

	it('is the one topic of an agency link', () => {
		expect(getLinkForcedTopicId({ agency })).toBe(17);
	});

	it('is none on a counsellor or topic link, or for several topics', () => {
		expect(getLinkForcedTopicId({ agency, consultant: {} })).toBeNull();
		expect(getLinkForcedTopicId({ agency, topic: { id: 3 } })).toBeNull();
		expect(
			getLinkForcedTopicId({ agency: { topicIds: [1, 2] } })
		).toBeNull();
		expect(getLinkForcedTopicId({})).toBeNull();
	});

	it('is the group topic on a group invite', () => {
		expect(
			getLinkForcedTopicId({
				agency,
				topic: { id: 3 },
				isGroupInvite: true
			})
		).toBe(17);
	});
});

describe('resolveDirectLinkZipcode', () => {
	it('keeps the postcode the URL names', () => {
		expect(
			resolveDirectLinkZipcode({
				urlZipcode: '12345',
				directLinkAgency: { postcode: '10965' }
			})
		).toBe('12345');
	});

	it("uses the linked agency's postcode", () => {
		expect(
			resolveDirectLinkZipcode({
				directLinkAgency: { postcode: '10965' }
			})
		).toBe('10965');
	});

	it("falls back to any of the counsellor's agencies", () => {
		expect(
			resolveDirectLinkZipcode({
				directLinkAgency: { postcode: null },
				consultantAgencies: [{ postcode: '' }, { postcode: '13353' }]
			})
		).toBe('13353');
	});

	it('never answers with the anonymous-guest placeholder', () => {
		// UserService reads 00000 as a Live Chat guest and hides the enquiry.
		expect(
			resolveDirectLinkZipcode({
				directLinkAgency: { postcode: '00000' }
			})
		).toBeUndefined();
	});

	it('answers undefined when nothing is known, so the person is asked', () => {
		expect(resolveDirectLinkZipcode({})).toBeUndefined();
	});
});

describe('filterRegistrationStepsForDirectLink — counsellor link postcode', () => {
	it('keeps the postcode step when no postcode is known', () => {
		const steps = filterRegistrationStepsForDirectLink(baseSteps, {
			preselectedConsultantId: 'c-1',
			preselectedConsultant: { agencies: [{ topicIds: [1] }] },
			directLinkAgency: { id: 1 }
		});

		expect(steps.map((step) => step.name)).toEqual([
			'zipcode',
			'account-data'
		]);
	});
});

/* Frank, 1 Dec 2026: "Zurück" on the first step ("Thema wählen") leads back
   to the login the person came from; it used to stay on the same step. */
describe('getPreviousStepUrl', () => {
	const steps = [
		{ name: 'topic-selection' },
		{ name: 'zipcode' },
		{ name: 'agency-selection' }
	];
	const makeStepUrl = (name: string) => `/registration/${name}`;

	it('goes back to the login from the first step', () => {
		expect(getPreviousStepUrl(steps, 0, makeStepUrl, '/login')).toBe(
			'/login'
		);
	});

	it('goes back one step from any later step', () => {
		expect(getPreviousStepUrl(steps, 2, makeStepUrl, '/login')).toBe(
			'/registration/zipcode'
		);
	});
});
