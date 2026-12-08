// @vitest-environment oriso-jsdom
import * as React from 'react';
import { useContext } from 'react';
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import {
	RegistrationContext,
	RegistrationProvider
} from './RegistrationProvider';
import { UrlParamsContext } from './UrlParamsProvider';
import { getUrlParameter } from '../../utils/getUrlParameter';
import {
	apiGetLinkJourney,
	apiGetRegistrationJourney
} from '../../api/apiGetJourney';
import type { Journey } from '../../components/journey/journeyModel';

vi.mock('../../utils/getUrlParameter', () => ({
	getUrlParameter: vi.fn()
}));
vi.mock('../../api/apiGetTopicId', () => ({
	apiGetTopicById: vi.fn()
}));
vi.mock('../../api', () => ({
	apiGetAgencyById: vi.fn(),
	apiGetConsultingType: vi.fn()
}));
vi.mock('../../api/apiGetJourney', () => ({
	apiGetRegistrationJourney: vi.fn(),
	apiGetLinkJourney: vi.fn()
}));
vi.mock('../../components/registration/topicSelection/TopicSelection', () => ({
	TopicSelection: () => null,
	MultipleTopicSelection: () => null,
	MainTopicSelection: () => null
}));
vi.mock('../../components/registration/zipcodeInput/ZipcodeInput', () => ({
	ZipcodeInput: () => null
}));
vi.mock(
	'../../components/registration/agencySelection/AgencySelection',
	() => ({
		AgencySelection: () => null
	})
);
vi.mock('../../components/registration/accountData/AccountData', () => ({
	AccountData: () => null
}));

const Probe = () => {
	const {
		availableSteps,
		multipleTopics,
		topicEntry,
		updateRegistrationData
	} = useContext(RegistrationContext);
	return (
		<>
			<button
				type="button"
				onClick={() =>
					updateRegistrationData?.({
						mainTopic: { id: 3, name: 'Alkohol' } as never
					})
				}
			>
				Alkohol
			</button>
			<span data-testid="mode">{topicEntry?.topicSelection}</span>
			<span data-testid="multiple">{String(multipleTopics)}</span>
			<span data-testid="steps">
				{(availableSteps ?? []).map(({ name }) => name).join(',')}
			</span>
		</>
	);
};

const renderProvider = () =>
	render(
		<UrlParamsContext.Provider
			value={{
				loaded: true,
				agency: null,
				consultingType: null,
				consultant: null,
				topic: null,
				slugFallback: undefined,
				zipcode: undefined
			}}
		>
			<MemoryRouter>
				<RegistrationProvider>
					<Probe />
				</RegistrationProvider>
			</MemoryRouter>
		</UrlParamsContext.Provider>
	);

const MULTIPLE = { topicSelection: 'multiple' as const };

const journey: Journey = {
	id: 'alcohol',
	conversationType: 'REGISTRATION',
	phases: {
		departure: [
			{
				id: 'topics',
				kind: 'addon',
				addon: 'topics',
				title: {},
				description: {}
			},
			{
				id: 't',
				kind: 'core',
				core: 'topic',
				title: {},
				description: {}
			},
			{
				id: 'a',
				kind: 'core',
				core: 'agency',
				title: {},
				description: {}
			}
		]
	}
};

describe('RegistrationProvider: the registration entry', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		vi.mocked(getUrlParameter).mockReturnValue(null);
		vi.mocked(apiGetLinkJourney).mockResolvedValue({
			journeyId: null,
			journey: null,
			entry: MULTIPLE
		});
		sessionStorage.clear();
	});
	afterEach(cleanup);

	it('asks one topic as today without an entry', async () => {
		vi.mocked(apiGetRegistrationJourney).mockResolvedValue({
			journeyId: null,
			journey: null
		});
		renderProvider();

		expect((await screen.findByTestId('mode')).textContent).toBe('single');
		expect(screen.getByTestId('multiple').textContent).toBe('false');
		expect(screen.getByTestId('steps').textContent).toBe(
			'topic-selection,zipcode,agency-selection,account-data'
		);
	});

	it('ticks several topics, then asks the main one, when the entry says so', async () => {
		vi.mocked(apiGetRegistrationJourney).mockResolvedValue({
			journeyId: null,
			journey: null,
			entry: MULTIPLE
		});
		renderProvider();

		await waitFor(() =>
			expect(screen.getByTestId('steps').textContent).toBe(
				'topic-selection,main-topic,zipcode,agency-selection,account-data'
			)
		);
		expect(screen.getByTestId('mode').textContent).toBe('multiple');
		expect(screen.getByTestId('multiple').textContent).toBe('true');
		expect(apiGetRegistrationJourney).toHaveBeenCalledWith(
			undefined,
			undefined
		);
	});

	it('keeps the entry when a topic journey without one loads, and skips its topics add-on', async () => {
		vi.mocked(apiGetRegistrationJourney).mockImplementation(
			async (topicId) =>
				topicId
					? { journeyId: 'alcohol', journey }
					: { journeyId: null, journey: null, entry: MULTIPLE }
		);
		renderProvider();
		fireEvent.click(await screen.findByRole('button', { name: 'Alkohol' }));

		await waitFor(() =>
			expect(apiGetRegistrationJourney).toHaveBeenCalledWith(3, undefined)
		);
		await waitFor(() =>
			expect(screen.getByTestId('steps').textContent).toBe(
				'topic-selection,main-topic,agency-selection,account-data'
			)
		);
		expect(screen.getByTestId('mode').textContent).toBe('multiple');
	});
});
