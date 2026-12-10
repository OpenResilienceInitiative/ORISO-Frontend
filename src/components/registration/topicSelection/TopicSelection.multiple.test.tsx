// @vitest-environment oriso-jsdom
import * as React from 'react';
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor
} from '@testing-library/react';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { MainTopicSelection, MultipleTopicSelection } from './TopicSelection';
import { apiGetTopicGroups } from '../../../api/apiGetTopicGroups';
import { apiGetTopicsData } from '../../../api/apiGetTopicsData';
import { LocaleContext } from '../../../globalState/context/LocaleContext';
import { RegistrationContext } from '../../../globalState/provider/RegistrationProvider';
import type { RegistrationData } from '../../../globalState/provider/RegistrationProvider';
import type { TopicsDataInterface } from '../../../globalState/interfaces/TopicsDataInterface';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));
vi.mock('../../../components/app/Loading', () => ({
	Loading: () => <div>loading topics</div>
}));
vi.mock('../../../globalState/provider/RegistrationProvider', async () => {
	const ReactModule = await import('react');
	return { RegistrationContext: ReactModule.createContext({}) };
});
vi.mock('../../../globalState/provider/UrlParamsProvider', async () => {
	const ReactModule = await import('react');
	return {
		UrlParamsContext: ReactModule.createContext({
			agency: null,
			consultingType: null,
			consultant: null,
			topic: null,
			loaded: true
		})
	};
});
vi.mock('../../../api/apiGetTopicGroups', () => ({
	apiGetTopicGroups: vi.fn()
}));
vi.mock('../../../api/apiGetTopicsData', () => ({
	apiGetTopicsData: vi.fn()
}));

const topic = (id: number, name: string) =>
	({
		id,
		name,
		slug: name.toLowerCase(),
		description: '',
		internalIdentifier: `topic-${id}`,
		titles: { short: name, long: name }
	}) as unknown as TopicsDataInterface;

const ALCOHOL = topic(1, 'Alkohol');
const GAMBLING = topic(2, 'Glücksspiele');
const CANNABIS = topic(3, 'Cannabis');

const renderStep = (
	Step: typeof MultipleTopicSelection,
	registrationData: Partial<RegistrationData>,
	onChange = vi.fn(),
	setDisabledNextButton = vi.fn(),
	topicIcons?: 'show' | 'hide'
) => {
	render(
		<LocaleContext.Provider
			value={{
				locale: 'de',
				initLocale: 'de',
				setLocale: vi.fn(),
				locales: ['de'],
				selectableLocales: ['de']
			}}
		>
			<RegistrationContext.Provider
				value={{
					registrationData: registrationData as RegistrationData,
					setDisabledNextButton,
					topicEntry: {
						topicSelection: 'multiple',
						topicIcons,
						mainTitle: { de: 'Was zuerst?' }
					}
				}}
			>
				<Step
					onChange={onChange}
					nextStepUrl="/next"
					onNextClick={vi.fn()}
				/>
			</RegistrationContext.Provider>
		</LocaleContext.Provider>
	);
	return { onChange, setDisabledNextButton };
};

describe('the topic screens of a registration that ticks several topics', () => {
	beforeEach(() => {
		vi.mocked(apiGetTopicsData).mockResolvedValue([
			ALCOHOL,
			GAMBLING,
			CANNABIS
		]);
		vi.mocked(apiGetTopicGroups).mockResolvedValue({
			data: { items: [] }
		} as never);
	});
	afterEach(() => {
		cleanup();
		vi.clearAllMocks();
	});

	it('ticks every topic that applies, and goes on only with one ticked', async () => {
		const { onChange, setDisabledNextButton } = renderStep(
			MultipleTopicSelection,
			{}
		);
		expect(
			await screen.findByText('registration.topicEntry.multipleTitle')
		).toBeTruthy();
		await waitFor(() =>
			expect(setDisabledNextButton).toHaveBeenLastCalledWith(true)
		);

		fireEvent.click(
			await screen.findByRole('checkbox', { name: /Alkohol/ })
		);
		await waitFor(() =>
			expect(onChange).toHaveBeenLastCalledWith(
				expect.objectContaining({ topicIds: [1], mainTopic: ALCOHOL })
			)
		);
		expect(setDisabledNextButton).toHaveBeenLastCalledWith(false);

		fireEvent.click(screen.getByRole('checkbox', { name: /Glücksspiele/ }));
		await waitFor(() =>
			expect(onChange).toHaveBeenLastCalledWith({ topicIds: [1, 2] })
		);
	});

	it('clears a main topic that is no longer ticked', async () => {
		const { onChange } = renderStep(MultipleTopicSelection, {
			topicIds: [1, 2, 3],
			mainTopic: CANNABIS
		});
		fireEvent.click(
			await screen.findByRole('checkbox', { name: /Cannabis/ })
		);
		await waitFor(() =>
			expect(onChange).toHaveBeenLastCalledWith(
				expect.objectContaining({
					topicIds: [1, 2],
					mainTopic: undefined
				})
			)
		);
	});

	it('offers only the ticked topics for the main topic', async () => {
		const { onChange } = renderStep(MainTopicSelection, {
			topicIds: [1, 2]
		});
		expect(await screen.findByText('Was zuerst?')).toBeTruthy();
		expect(await screen.findAllByRole('radio')).toHaveLength(2);
		expect(screen.queryByText('Cannabis')).toBeNull();

		fireEvent.click(screen.getByRole('radio', { name: /Glücksspiele/ }));
		expect(onChange).toHaveBeenLastCalledWith(
			expect.objectContaining({ mainTopic: GAMBLING })
		);
	});

	it('lists the topics in the order of the one category that holds them all', async () => {
		vi.mocked(apiGetTopicGroups).mockResolvedValue({
			data: {
				items: [{ id: 9, name: { de: 'Sucht' }, topicIds: [3, 1, 2] }]
			}
		} as never);
		renderStep(MultipleTopicSelection, {});
		const names = (
			await screen.findAllByText(/^(Alkohol|Glücksspiele|Cannabis)$/)
		).map((node) => node.textContent);
		expect(names).toEqual(['Cannabis', 'Alkohol', 'Glücksspiele']);
	});

	it('keeps Weiter disabled until a main topic is chosen', async () => {
		const { setDisabledNextButton } = renderStep(MainTopicSelection, {
			topicIds: [1, 2]
		});
		await screen.findAllByRole('radio');
		expect(setDisabledNextButton).toHaveBeenLastCalledWith(true);
		fireEvent.click(screen.getByRole('radio', { name: /Alkohol/ }));
		await waitFor(() =>
			expect(setDisabledNextButton).toHaveBeenLastCalledWith(false)
		);
	});

	it.each([MultipleTopicSelection, MainTopicSelection])(
		'shows the topic pictures unless the entry hides them (%#)',
		async (Step) => {
			renderStep(Step, { topicIds: [1, 2] }, vi.fn(), vi.fn(), 'show');
			await screen.findByRole(
				Step === MultipleTopicSelection ? 'checkbox' : 'radio',
				{ name: /Alkohol/ }
			);
			expect(
				document.querySelectorAll('.MuiAvatar-root').length
			).toBeGreaterThan(0);
			cleanup();

			renderStep(Step, { topicIds: [1, 2] }, vi.fn(), vi.fn(), 'hide');
			await screen.findByRole(
				Step === MultipleTopicSelection ? 'checkbox' : 'radio',
				{ name: /Alkohol/ }
			);
			expect(document.querySelector('.MuiAvatar-root')).toBeNull();
		}
	);
});
