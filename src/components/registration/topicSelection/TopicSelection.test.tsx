// @vitest-environment oriso-jsdom
import * as React from 'react';
import {
	act,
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
import { TopicSelection } from './TopicSelection';
import { apiGetTopicGroups } from '../../../api/apiGetTopicGroups';
import { apiGetTopicsData } from '../../../api/apiGetTopicsData';
import { apiGetAgencyTopicsAvailable } from '../../../api/apiGetAgencyTopicsAvailable';
import { LocaleContext } from '../../../globalState/context/LocaleContext';
import { RegistrationContext } from '../../../globalState/provider/RegistrationProvider';
import type { RegistrationData } from '../../../globalState/provider/RegistrationProvider';
import { UrlParamsContext } from '../../../globalState/provider/UrlParamsProvider';
import { TopicsDataInterface } from '../../../globalState/interfaces/TopicsDataInterface';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, fallback?: string) => fallback ?? key
	})
}));

vi.mock('../../../components/app/Loading', () => ({
	Loading: () => <div>loading topics</div>
}));

vi.mock('../../../globalState/provider/RegistrationProvider', async () => {
	const ReactModule = await import('react');

	return {
		RegistrationContext: ReactModule.createContext({})
	};
});

vi.mock('../../../globalState/provider/UrlParamsProvider', async () => {
	const ReactModule = await import('react');

	return {
		UrlParamsContext: ReactModule.createContext({
			agency: null,
			consultingType: null,
			consultant: null,
			topic: null,
			loaded: true,
			slugFallback: undefined,
			zipcode: undefined
		})
	};
});

vi.mock('../../../api/apiGetTopicGroups', () => ({
	apiGetTopicGroups: vi.fn()
}));

vi.mock('../../../api/apiGetTopicsData', () => ({
	apiGetTopicsData: vi.fn()
}));

vi.mock('../../../api/apiGetAgencyTopicsAvailable', () => ({
	apiGetAgencyTopicsAvailable: vi.fn()
}));

const apiGetTopicGroupsMock = vi.mocked(apiGetTopicGroups);
const apiGetTopicsDataMock = vi.mocked(apiGetTopicsData);
const apiGetAgencyTopicsAvailableMock = vi.mocked(apiGetAgencyTopicsAvailable);

const topic = (id: number, name: string): TopicsDataInterface => ({
	id,
	name,
	slug: name.toLowerCase().replace(/\s+/g, '-'),
	description: '',
	internalIdentifier: `topic-${id}`,
	status: 'ACTIVE',
	createDate: '2026-06-25T00:00:00Z',
	updateDate: '2026-06-25T00:00:00Z',
	fallbackUrl: '',
	titles: {
		short: name,
		long: name,
		registrationDropdown: name,
		welcome: name
	}
});

const topicWithSlug = (
	id: number,
	name: string,
	slug: string
): TopicsDataInterface => ({
	...topic(id, name),
	slug,
	internalIdentifier: slug
});

const renderTopicSelection = (onChange = vi.fn()) =>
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
			<UrlParamsContext.Provider
				value={{
					agency: null,
					consultingType: null,
					consultant: null,
					topic: null,
					loaded: true,
					slugFallback: undefined,
					zipcode: undefined
				}}
			>
				<RegistrationContext.Provider
					value={{
						registrationData: {} as RegistrationData,
						setDisabledNextButton: vi.fn()
					}}
				>
					<TopicSelection
						onChange={onChange}
						nextStepUrl="/next"
						onNextClick={vi.fn()}
					/>
				</RegistrationContext.Provider>
			</UrlParamsContext.Provider>
		</LocaleContext.Provider>
	);

/** Like LocaleProvider: the `lang` cookie the topic API reads is written in the parent's effect. */
const CookieWritingLocale = ({
	locale,
	children
}: {
	locale: string;
	children: React.ReactNode;
}) => {
	React.useEffect(() => {
		document.cookie = `lang=${locale}`;
	}, [locale]);
	return (
		<LocaleContext.Provider
			value={{
				locale,
				initLocale: 'de',
				setLocale: vi.fn(),
				locales: ['de', 'en'],
				selectableLocales: ['de', 'en']
			}}
		>
			{children}
		</LocaleContext.Provider>
	);
};

const selectionIn = (locale: string) => (
	<CookieWritingLocale locale={locale}>
		<UrlParamsContext.Provider
			value={{
				agency: null,
				consultingType: null,
				consultant: null,
				topic: null,
				loaded: true,
				slugFallback: undefined,
				zipcode: undefined
			}}
		>
			<RegistrationContext.Provider
				value={{
					registrationData: {} as RegistrationData,
					setDisabledNextButton: vi.fn()
				}}
			>
				<TopicSelection
					onChange={vi.fn()}
					nextStepUrl="/next"
					onNextClick={vi.fn()}
				/>
			</RegistrationContext.Provider>
		</UrlParamsContext.Provider>
	</CookieWritingLocale>
);

describe('TopicSelection', () => {
	beforeEach(() => {
		// An older AgencyService without the endpoint: the full list stays.
		apiGetAgencyTopicsAvailableMock.mockRejectedValue(new Error('404'));
	});

	afterEach(() => {
		cleanup();
		vi.clearAllMocks();
		vi.unstubAllGlobals();
	});

	it('renders public topics without requiring legacy agency coverage', async () => {
		apiGetTopicsDataMock.mockResolvedValue([
			topic(9, 'Schuldenberatung'),
			topic(10, 'Mietberatung')
		]);
		apiGetTopicGroupsMock.mockResolvedValue({
			data: {
				items: [
					{
						id: 1,
						name: 'Allgemein',
						topicIds: [9, 10]
					}
				]
			}
		});

		renderTopicSelection();

		expect(await screen.findByText('Schuldenberatung')).toBeDefined();
		expect(screen.getByText('Mietberatung')).toBeDefined();
	});

	it('renders the curated presentation categories with duplicate topic placements', async () => {
		vi.stubGlobal('scrollTo', vi.fn());
		apiGetTopicsDataMock.mockResolvedValue([
			topicWithSlug(
				1,
				'Allgemeine Sozialberatung',
				'general-social-counselling'
			),
			topicWithSlug(
				2,
				'Kinder und Jugendliche',
				'children-youth-counselling'
			),
			topicWithSlug(
				3,
				'[U25] Suizidprävention',
				'u25-suicide-prevention'
			),
			topicWithSlug(
				4,
				'Rechtliche Betreuung und Vorsorge',
				'legal-guardianship-advance-care'
			),
			topicWithSlug(7, 'HIV und Aids', 'hiv-aids'),
			topicWithSlug(
				8,
				'Kinder- und Jugend-Reha',
				'child-youth-rehabilitation'
			),
			topicWithSlug(
				9,
				'Aus-/Rück- und Weiterwanderung',
				'initial-return-further-migration'
			),
			topicWithSlug(10, 'Eltern und Familie', 'parents-and-family'),
			topicWithSlug(
				11,
				'Behinderung und psychische Beeinträchtigung',
				'disability-psychological-impairment'
			),
			topicWithSlug(15, 'Leben im Alter', 'life-in-old-age'),
			topicWithSlug(
				16,
				'Kuren für Mütter und Väter',
				'cures-mothers-fathers'
			)
		]);

		renderTopicSelection();

		expect(
			await screen.findByText('Alter', {}, { timeout: 5000 })
		).toBeDefined();
		expect(
			screen.getByText('Besondere Lebenssituationen & Krisen')
		).toBeDefined();
		expect(screen.getByText('Gesundheit & Sucht')).toBeDefined();
		expect(
			screen.getByText(
				'Kinder, Jugend, Erwachsene, Schwangerschaft und Familie'
			)
		).toBeDefined();
		expect(screen.getByText('Migration')).toBeDefined();
		expect(
			screen.getByText('Teilhabe für Menschen mit Beeinträchtigungen')
		).toBeDefined();

		fireEvent.click(
			screen.getByText('Besondere Lebenssituationen & Krisen')
		);
		fireEvent.click(screen.getByText('Gesundheit & Sucht'));

		await waitFor(
			() => {
				expect(
					screen.getAllByText('[U25] Suizidprävention')
				).toHaveLength(2);
			},
			{ timeout: 5000 }
		);

		const duplicateRows = screen
			.getAllByText('[U25] Suizidprävention')
			.map((node) => node.closest('[role="radio"]'));

		fireEvent.click(duplicateRows[1]!);

		expect(
			duplicateRows.filter(
				(row) => row?.getAttribute('aria-checked') === 'true'
			)
		).toHaveLength(1);
		expect(duplicateRows[1]?.getAttribute('tabindex')).toBe('0');
		expect(duplicateRows[0]?.getAttribute('tabindex')).toBe('-1');

		fireEvent.keyDown(duplicateRows[1]!, { key: 'ArrowUp' });

		await waitFor(
			() => {
				const radios = screen.getAllByRole('radio');
				expect(
					radios.filter(
						(row) => row.getAttribute('aria-checked') === 'true'
					)
				).toHaveLength(1);
				expect(
					radios.filter((row) => row.getAttribute('tabindex') === '0')
				).toHaveLength(1);
			},
			{ timeout: 5000 }
		);
	}, 15000);

	it('shows the categories the topic service ships, in their order and with their pictures', async () => {
		apiGetTopicsDataMock.mockResolvedValue([
			{
				...topic(9, 'Schuldenberatung'),
				icon: 'data:image/png;base64,AAAA'
			},
			{ ...topic(10, 'Mietberatung'), icon: 'data:image/png;base64,BBBB' }
		]);
		apiGetTopicGroupsMock.mockResolvedValue({
			data: {
				items: [
					{
						id: 4,
						name: 'Wohnen',
						icon: 'data:image/png;base64,CCCC',
						topicIds: [10]
					},
					{
						id: 2,
						name: 'Geld',
						icon: 'data:image/png;base64,DDDD',
						topicIds: [9]
					}
				]
			}
		});

		renderTopicSelection();

		const wohnen = await screen.findByText('Wohnen');
		const geld = screen.getByText('Geld');
		expect(
			wohnen.compareDocumentPosition(geld) &
				Node.DOCUMENT_POSITION_FOLLOWING
		).toBeTruthy();
		expect(
			document.querySelector('img[src="data:image/png;base64,CCCC"]')
		).not.toBeNull();
	});

	it('picks a topic row together with the picture it shows there', async () => {
		vi.stubGlobal('scrollTo', vi.fn());
		apiGetTopicsDataMock.mockResolvedValue([
			{ ...topic(10, 'Mietberatung'), icon: 'data:image/png;base64,BBBB' }
		]);
		apiGetTopicGroupsMock.mockResolvedValue({
			data: {
				items: [
					{
						id: 4,
						name: 'Wohnen',
						icon: 'data:image/png;base64,CCCC',
						topicIds: [10]
					}
				]
			}
		});
		const onChange = vi.fn();
		renderTopicSelection(onChange);

		fireEvent.click(await screen.findByText('Wohnen'));
		fireEvent.click(await screen.findByText('Mietberatung'));

		await waitFor(() =>
			expect(onChange).toHaveBeenCalledWith(
				expect.objectContaining({
					mainTopic: expect.objectContaining({ id: 10 }),
					topicGroupId: 4,
					topicIcon: 'data:image/png;base64,BBBB'
				})
			)
		);
	});

	it('leaves loading state when the public topics request fails', async () => {
		apiGetTopicsDataMock.mockRejectedValue(new Error('network'));

		renderTopicSelection();

		await waitFor(() => {
			expect(screen.queryByText('loading topics')).toBeNull();
		});
		expect(apiGetTopicGroupsMock).not.toHaveBeenCalled();
	});

	it('shows a visible error alert with retry when the topics request fails', async () => {
		apiGetTopicsDataMock.mockRejectedValueOnce(new Error('network'));

		renderTopicSelection();

		const alert = await screen.findByRole('alert');
		expect(alert.textContent).toContain('registration.topic.loadError');

		// Retry refetches and replaces the alert with the loaded topics.
		apiGetTopicsDataMock.mockResolvedValueOnce([
			topic(9, 'Schuldenberatung')
		]);
		fireEvent.click(
			screen.getByRole('button', {
				name: 'registration.topic.loadErrorRetry'
			})
		);

		expect(await screen.findByText('Schuldenberatung')).toBeDefined();
		expect(screen.queryByRole('alert')).toBeNull();
		expect(apiGetTopicsDataMock).toHaveBeenCalledTimes(2);
	});

	it('shows an empty state instead of an error when the request succeeds with no topics', async () => {
		apiGetTopicsDataMock.mockResolvedValue([]);

		renderTopicSelection();

		const emptyState = await screen.findByRole('status');
		expect(emptyState.textContent).toContain('registration.topic.empty');
		expect(screen.queryByRole('alert')).toBeNull();
	});

	it('asks for the topics in the new language after a language switch', async () => {
		const asked: string[] = [];
		apiGetTopicsDataMock.mockImplementation(async () => {
			asked.push(/lang=(\w+)/.exec(document.cookie)?.[1] ?? '');
			return [topic(9, 'Schuldenberatung')];
		});
		apiGetTopicGroupsMock.mockResolvedValue({ data: { items: [] } });

		const view = render(selectionIn('de'));
		await screen.findByText('Schuldenberatung');
		view.rerender(selectionIn('en'));

		await waitFor(() => expect(asked).toHaveLength(2));
		expect(asked[1]).toBe('en');
	});

	/* Frank, 11 Dec 2026 (FE#2926): only topics with at least one active
	   agency are offered; a category left without one is not shown. */
	describe('only topics with an active agency', () => {
		const groups = {
			data: {
				items: [
					{
						id: 1,
						name: 'Geld',
						icon: 'data:image/png;base64,AAAA',
						topicIds: [9, 10]
					},
					{
						id: 2,
						name: 'Ankommen',
						icon: 'data:image/png;base64,BBBB',
						topicIds: [11]
					}
				]
			}
		};

		it('hides topics without an active agency and the empty category', async () => {
			apiGetTopicsDataMock.mockResolvedValue([
				topic(9, 'Schuldenberatung'),
				topic(10, 'Mietberatung'),
				topic(11, 'Migration')
			]);
			apiGetTopicGroupsMock.mockResolvedValue(groups);
			apiGetAgencyTopicsAvailableMock.mockResolvedValue([9, 10]);

			renderTopicSelection();

			fireEvent.click(await screen.findByText('Geld'));
			expect(await screen.findByText('Schuldenberatung')).toBeDefined();
			expect(screen.getByText('Mietberatung')).toBeDefined();
			expect(screen.queryByText('Ankommen')).toBeNull();
			expect(screen.queryByText('Migration')).toBeNull();
		});

		it('keeps every topic when the endpoint is unavailable', async () => {
			apiGetTopicsDataMock.mockResolvedValue([
				topic(9, 'Schuldenberatung'),
				topic(11, 'Migration')
			]);
			apiGetTopicGroupsMock.mockResolvedValue(groups);
			apiGetAgencyTopicsAvailableMock.mockRejectedValue(new Error('404'));

			renderTopicSelection();

			expect(await screen.findByText('Geld')).toBeDefined();
			fireEvent.click(screen.getByText('Ankommen'));
			expect(await screen.findByText('Migration')).toBeDefined();
		});

		it('keeps every topic when the answer is an empty list', async () => {
			apiGetTopicsDataMock.mockResolvedValue([
				topic(9, 'Schuldenberatung'),
				topic(11, 'Migration')
			]);
			apiGetTopicGroupsMock.mockResolvedValue(groups);
			apiGetAgencyTopicsAvailableMock.mockResolvedValue([]);

			renderTopicSelection();

			expect(await screen.findByText('Geld')).toBeDefined();
			await waitFor(() =>
				expect(apiGetAgencyTopicsAvailableMock).toHaveBeenCalled()
			);
			await act(async () => undefined);
			expect(screen.getByText('Ankommen')).toBeDefined();
		});

		it('shows every topic at once and narrows the list when the answer arrives', async () => {
			apiGetTopicsDataMock.mockResolvedValue([
				topic(9, 'Schuldenberatung'),
				topic(11, 'Migration')
			]);
			apiGetTopicGroupsMock.mockResolvedValue(groups);
			let answer: (ids: number[]) => void = () => undefined;
			apiGetAgencyTopicsAvailableMock.mockReturnValue(
				new Promise((resolve) => {
					answer = resolve;
				})
			);

			renderTopicSelection();

			expect(await screen.findByText('Ankommen')).toBeDefined();
			await act(async () => answer([9]));
			await waitFor(() =>
				expect(screen.queryByText('Ankommen')).toBeNull()
			);
			expect(screen.getByText('Geld')).toBeDefined();
		});

		it('clears a restored topic no active agency offers any more', async () => {
			apiGetTopicsDataMock.mockResolvedValue([
				topic(9, 'Schuldenberatung'),
				topic(11, 'Migration')
			]);
			apiGetTopicGroupsMock.mockResolvedValue(groups);
			apiGetAgencyTopicsAvailableMock.mockResolvedValue([9]);
			const updateRegistrationData = vi.fn();
			const setDisabledNextButton = vi.fn();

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
							registrationData: {
								mainTopic: topic(11, 'Migration'),
								topicGroupId: 2,
								topicIcon: 'data:image/png;base64,BBBB'
							} as RegistrationData,
							setDisabledNextButton,
							updateRegistrationData
						}}
					>
						<TopicSelection
							onChange={vi.fn()}
							nextStepUrl="/next"
							onNextClick={vi.fn()}
						/>
					</RegistrationContext.Provider>
				</LocaleContext.Provider>
			);

			await waitFor(() =>
				expect(updateRegistrationData).toHaveBeenCalledWith({
					mainTopic: undefined,
					mainTopicId: undefined,
					topicGroupId: undefined,
					topicIcon: undefined
				})
			);
			expect(setDisabledNextButton).toHaveBeenLastCalledWith(true);
		});

		it("shows a linked agency's own topics without asking", async () => {
			apiGetTopicsDataMock.mockResolvedValue([
				topic(9, 'Schuldenberatung'),
				topic(11, 'Migration')
			]);
			apiGetTopicGroupsMock.mockResolvedValue(groups);
			apiGetAgencyTopicsAvailableMock.mockResolvedValue([9]);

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
					<UrlParamsContext.Provider
						value={{
							agency: { id: 5, topicIds: [9, 11] } as never,
							consultingType: null,
							consultant: null,
							topic: null,
							loaded: true,
							slugFallback: undefined,
							zipcode: undefined
						}}
					>
						<RegistrationContext.Provider
							value={{
								registrationData: {} as RegistrationData,
								setDisabledNextButton: vi.fn()
							}}
						>
							<TopicSelection
								onChange={vi.fn()}
								nextStepUrl="/next"
								onNextClick={vi.fn()}
							/>
						</RegistrationContext.Provider>
					</UrlParamsContext.Provider>
				</LocaleContext.Provider>
			);

			expect(await screen.findByText('Migration')).toBeDefined();
			expect(apiGetAgencyTopicsAvailableMock).not.toHaveBeenCalled();
		});
	});
});
