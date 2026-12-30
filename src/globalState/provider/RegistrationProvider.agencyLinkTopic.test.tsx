// @vitest-environment oriso-jsdom
import * as React from 'react';
import { useContext } from 'react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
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
import { LocaleContext } from '../context/LocaleContext';
import { apiGetTopicById } from '../../api/apiGetTopicId';
import { apiGetConsultingType } from '../../api';
import { getUrlParameter } from '../../utils/getUrlParameter';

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
vi.mock('../../components/registration/topicSelection/TopicSelection', () => ({
	TopicSelection: () => null
}));
vi.mock('../../components/registration/zipcodeInput/ZipcodeInput', () => ({
	ZipcodeInput: () => null
}));
vi.mock(
	'../../components/registration/agencySelection/AgencySelection',
	() => ({ AgencySelection: () => null })
);
vi.mock('../../components/registration/accountData/AccountData', () => ({
	AccountData: () => null
}));

const topicMock = vi.mocked(apiGetTopicById);
const consultingTypeMock = vi.mocked(apiGetConsultingType);

const grief = { id: 17, name: 'Trauerberatung' };

const Probe = () => {
	const { registrationData, availableSteps, linkForcedTopicId } =
		useContext(RegistrationContext);
	return (
		<div>
			<span data-testid="main-topic">
				{registrationData?.mainTopic?.id ?? 'none'}
			</span>
			<span data-testid="main-topic-name">
				{registrationData?.mainTopic?.name ?? 'none'}
			</span>
			<span data-testid="topic-group">
				{registrationData?.topicGroupId ?? 'none'}
			</span>
			<span data-testid="topic-icon">
				{registrationData?.topicIcon ?? 'none'}
			</span>
			<span data-testid="forced">{linkForcedTopicId ?? 'none'}</span>
			<span data-testid="steps">
				{availableSteps?.map(({ name }) => name).join(',')}
			</span>
		</div>
	);
};

const agencyLink = (topicIds: number[], locale = 'de') => (
	<LocaleContext.Provider
		value={{
			locale,
			initLocale: 'de',
			setLocale: vi.fn(),
			locales: ['de', 'en'],
			selectableLocales: ['de', 'en']
		}}
	>
		<UrlParamsContext.Provider
			value={{
				loaded: true,
				agency: {
					id: 19,
					name: 'Beratungsstelle',
					postcode: '10115',
					topicIds,
					consultingType: 1
				} as never,
				consultingType: null,
				consultant: null,
				topic: null,
				slugFallback: undefined,
				zipcode: undefined
			}}
		>
			<MemoryRouter
				initialEntries={['/registration/topic-selection?aid=19']}
			>
				<RegistrationProvider>
					<Probe />
				</RegistrationProvider>
			</MemoryRouter>
		</UrlParamsContext.Provider>
	</LocaleContext.Provider>
);
const renderAgencyLink = (topicIds: number[]) => render(agencyLink(topicIds));

const steps = () => screen.getByTestId('steps').textContent;
const mainTopic = () => screen.getByTestId('main-topic').textContent;

/**
 * Frank, 11 Dec 2026 (FE#2926): an `aid` link to an agency with exactly one
 * topic skips "Thema wählen"; that topic becomes the chosen one so the
 * request carries its mainTopicId.
 */
describe('RegistrationProvider — agency link with one topic', () => {
	beforeEach(() => {
		vi.mocked(getUrlParameter).mockImplementation((name: string) =>
			name === 'aid' ? '19' : null
		);
		sessionStorage.clear();
		consultingTypeMock.mockResolvedValue({ id: 1 } as never);
	});

	afterEach(() => {
		cleanup();
		vi.clearAllMocks();
	});

	it('chooses the single topic and skips the topic step', async () => {
		topicMock.mockResolvedValue(grief as never);

		renderAgencyLink([17]);

		await waitFor(() => expect(mainTopic()).toBe('17'));
		expect(topicMock).toHaveBeenCalledWith(17);
		await waitFor(() => expect(steps()).toBe('account-data'));
	});

	it('keeps the topic step when the single topic cannot be loaded', async () => {
		topicMock.mockRejectedValue(new Error('503'));

		renderAgencyLink([17]);

		await waitFor(() => expect(topicMock).toHaveBeenCalled());
		// Let the rejection settle before looking.
		await act(async () => {
			await topicMock.mock.results[0].value.catch(() => undefined);
		});
		expect(mainTopic()).toBe('none');
		expect(steps()).toBe('topic-selection,account-data');
	});

	it('replaces the category and picture of an earlier pick', async () => {
		sessionStorage.setItem(
			'registrationData',
			JSON.stringify({ topicGroupId: 3, topicIcon: 'old.png' })
		);
		topicMock.mockResolvedValue(grief as never);

		renderAgencyLink([17]);

		await waitFor(() => expect(mainTopic()).toBe('17'));
		expect(screen.getByTestId('topic-group').textContent).toBe('none');
		expect(screen.getByTestId('topic-icon').textContent).toBe('none');
		expect(screen.getByTestId('forced').textContent).toBe('17');
	});

	it('loads the topic again in the new language', async () => {
		topicMock.mockResolvedValueOnce(grief as never);
		topicMock.mockResolvedValue({ id: 17, name: 'Grief' } as never);

		const view = render(agencyLink([17], 'de'));
		await waitFor(() => expect(mainTopic()).toBe('17'));
		view.rerender(agencyLink([17], 'en'));

		await waitFor(() =>
			expect(screen.getByTestId('main-topic-name').textContent).toBe(
				'Grief'
			)
		);
		expect(topicMock).toHaveBeenCalledTimes(2);
	});

	it('shows the topic step for an agency with two topics', async () => {
		renderAgencyLink([17, 18]);

		await waitFor(() =>
			expect(steps()).toBe('topic-selection,account-data')
		);
		expect(topicMock).not.toHaveBeenCalled();
		expect(mainTopic()).toBe('none');
	});

	it('leaves an agency without topics as before', async () => {
		renderAgencyLink([]);

		await waitFor(() =>
			expect(steps()).toBe('topic-selection,account-data')
		);
		expect(topicMock).not.toHaveBeenCalled();
	});
});
