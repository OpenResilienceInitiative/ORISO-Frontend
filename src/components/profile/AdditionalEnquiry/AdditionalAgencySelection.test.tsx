// @vitest-environment oriso-jsdom

import * as React from 'react';
import {
	act,
	cleanup,
	fireEvent,
	render,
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
import { AdditionalAgencySelection } from './AdditionalAgencySelection';

const apiGetAgenciesByTenant = vi.fn();

vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));

vi.mock('../../../api', () => ({
	apiGetAgenciesByTenant: (postcode: string, topicId: number) =>
		apiGetAgenciesByTenant(postcode, topicId),
	FETCH_ERRORS: { EMPTY: 'EMPTY' }
}));

vi.mock('../../inputField/InputField', () => ({
	InputField: ({ item, inputHandle }: any) => (
		<input
			aria-label={item.name}
			value={item.content}
			onChange={inputHandle}
		/>
	)
}));

vi.mock('../../text/Text', () => ({
	Text: ({ text }: { text: string }) => <p>{text}</p>
}));

vi.mock('../../headline/Headline', () => ({
	Headline: ({ text }: { text: string }) => <h2>{text}</h2>
}));

vi.mock('../../agencyRadioSelect/AgencyRadioSelect', () => ({
	AgencyRadioSelect: ({ agency }: any) => (
		<div data-testid={`agency-${agency.id}`}>{agency.name}</div>
	)
}));

vi.mock('../../button/Button', () => ({
	Button: ({ item, buttonHandle }: any) => (
		<button onClick={() => buttonHandle()}>{item.label}</button>
	),
	BUTTON_TYPES: { SECONDARY: 'SECONDARY' }
}));

const SUICIDE_PREVENTION_TOPIC = 3;
const SOCIAL_COUNSELLING_TOPIC = 1;

const agencyForSuicidePrevention = {
	id: 1,
	name: 'Test',
	postcode: '21212',
	consultingType: 1,
	topicIds: [SUICIDE_PREVENTION_TOPIC]
};

describe('AdditionalAgencySelection', () => {
	beforeEach(() => {
		apiGetAgenciesByTenant.mockReset();
	});

	afterEach(() => {
		cleanup();
	});

	/**
	 * ORISO-Frontend#1143: the agency list is queried per topic. When the asker
	 * switches to a topic this agency does not serve, the previously selected
	 * agency must not survive into the submitted enquiry.
	 */
	it('drops the selected agency when the topic no longer offers it', async () => {
		const onAgencyChange = vi.fn();
		apiGetAgenciesByTenant.mockResolvedValue([agencyForSuicidePrevention]);

		const { rerender } = render(
			<AdditionalAgencySelection
				selectedTopicId={SUICIDE_PREVENTION_TOPIC}
				initialPostcode="21212"
				onAgencyChange={onAgencyChange}
				onPostcodeChange={vi.fn()}
			/>
		);

		await waitFor(() =>
			expect(onAgencyChange).toHaveBeenCalledWith(
				expect.objectContaining({ id: agencyForSuicidePrevention.id })
			)
		);

		// no agency serves the newly picked topic at this postcode
		apiGetAgenciesByTenant.mockResolvedValue([]);
		onAgencyChange.mockClear();

		rerender(
			<AdditionalAgencySelection
				selectedTopicId={SOCIAL_COUNSELLING_TOPIC}
				initialPostcode="21212"
				onAgencyChange={onAgencyChange}
				onPostcodeChange={vi.fn()}
			/>
		);

		await waitFor(() =>
			expect(apiGetAgenciesByTenant).toHaveBeenCalledWith(
				'21212',
				SOCIAL_COUNSELLING_TOPIC
			)
		);

		await waitFor(() => expect(onAgencyChange).toHaveBeenCalledWith(null));
		expect(onAgencyChange).not.toHaveBeenCalledWith(
			expect.objectContaining({ id: agencyForSuicidePrevention.id })
		);
	});

	// #1655: every topic is offered now, so "no centre here" is a normal answer.
	it('says that no centre was found when none serves the topic here', async () => {
		apiGetAgenciesByTenant.mockResolvedValue([agencyForSuicidePrevention]);

		const { rerender, findByTestId, findByText, queryByText } = render(
			<AdditionalAgencySelection
				selectedTopicId={SUICIDE_PREVENTION_TOPIC}
				initialPostcode="21212"
				onAgencyChange={vi.fn()}
				onPostcodeChange={vi.fn()}
			/>
		);
		await findByTestId(`agency-${agencyForSuicidePrevention.id}`);
		expect(
			queryByText('registration.agencySelection.noAgencies')
		).toBeNull();

		apiGetAgenciesByTenant.mockResolvedValue([]);
		rerender(
			<AdditionalAgencySelection
				selectedTopicId={SOCIAL_COUNSELLING_TOPIC}
				initialPostcode="21212"
				onAgencyChange={vi.fn()}
				onPostcodeChange={vi.fn()}
			/>
		);

		expect(
			await findByText('registration.agencySelection.noAgencies')
		).toBeTruthy();
	});

	it('selects the first agency the newly picked topic offers', async () => {
		const onAgencyChange = vi.fn();
		apiGetAgenciesByTenant.mockResolvedValue([agencyForSuicidePrevention]);

		const { rerender } = render(
			<AdditionalAgencySelection
				selectedTopicId={SUICIDE_PREVENTION_TOPIC}
				initialPostcode="21212"
				onAgencyChange={onAgencyChange}
				onPostcodeChange={vi.fn()}
			/>
		);

		await waitFor(() =>
			expect(onAgencyChange).toHaveBeenCalledWith(
				expect.objectContaining({ id: 1 })
			)
		);

		const agencyForSocialCounselling = {
			id: 8,
			name: 'AVV Demo Beratungsstelle',
			postcode: '55116',
			consultingType: 1,
			topicIds: [SOCIAL_COUNSELLING_TOPIC]
		};
		apiGetAgenciesByTenant.mockResolvedValue([agencyForSocialCounselling]);
		onAgencyChange.mockClear();

		rerender(
			<AdditionalAgencySelection
				selectedTopicId={SOCIAL_COUNSELLING_TOPIC}
				initialPostcode="21212"
				onAgencyChange={onAgencyChange}
				onPostcodeChange={vi.fn()}
			/>
		);

		await waitFor(() =>
			expect(onAgencyChange).toHaveBeenCalledWith(
				expect.objectContaining({ id: agencyForSocialCounselling.id })
			)
		);
	});

	describe('the answer belongs to the topic on screen (#3066)', () => {
		const NO_CENTRE = 'registration.agencySelection.noAgencies';
		const FAILED = 'registration.agencySelection.loadError';
		const RETRY = 'registration.agencySelection.loadErrorRetry';

		const deferred = () => {
			let resolve!: (agencies: unknown[]) => void;
			const promise = new Promise<unknown[]>((r) => (resolve = r));
			return { promise, resolve };
		};

		const selection = (topicId: number, onAgencyChange = vi.fn()) => (
			<AdditionalAgencySelection
				selectedTopicId={topicId}
				initialPostcode="21212"
				onAgencyChange={onAgencyChange}
				onPostcodeChange={vi.fn()}
			/>
		);

		it('ignores the late answer for the topic picked before', async () => {
			const first = deferred();
			const second = deferred();
			apiGetAgenciesByTenant.mockImplementation((_postcode, topicId) =>
				topicId === SUICIDE_PREVENTION_TOPIC
					? first.promise
					: second.promise
			);
			const onAgencyChange = vi.fn();
			const { rerender, findByText, queryByTestId } = render(
				selection(SUICIDE_PREVENTION_TOPIC, onAgencyChange)
			);
			rerender(selection(SOCIAL_COUNSELLING_TOPIC, onAgencyChange));

			await act(async () => second.resolve([]));
			await findByText(NO_CENTRE);
			await act(async () => first.resolve([agencyForSuicidePrevention]));

			expect(queryByTestId('agency-1')).toBeNull();
			expect(onAgencyChange).not.toHaveBeenCalledWith(
				expect.objectContaining({ id: 1 })
			);
		});

		it('withdraws the old centre while the new topic is being searched', async () => {
			apiGetAgenciesByTenant.mockResolvedValueOnce([
				agencyForSuicidePrevention
			]);
			const onAgencyChange = vi.fn();
			const { rerender, findByTestId, queryByTestId, queryByText } =
				render(selection(SUICIDE_PREVENTION_TOPIC, onAgencyChange));
			await findByTestId('agency-1');

			apiGetAgenciesByTenant.mockReturnValueOnce(deferred().promise);
			rerender(selection(SOCIAL_COUNSELLING_TOPIC, onAgencyChange));

			expect(queryByTestId('agency-1')).toBeNull();
			expect(onAgencyChange).toHaveBeenLastCalledWith(null);
			// Not known yet, so it must not claim that there is no centre.
			expect(queryByText(NO_CENTRE)).toBeNull();
		});

		it('keeps the chosen centre when the new topic offers it as well', async () => {
			const other = { ...agencyForSuicidePrevention, id: 2 };
			apiGetAgenciesByTenant.mockResolvedValueOnce([
				agencyForSuicidePrevention
			]);
			const onAgencyChange = vi.fn();
			const { rerender, findByTestId } = render(
				selection(SUICIDE_PREVENTION_TOPIC, onAgencyChange)
			);
			await findByTestId('agency-1');

			apiGetAgenciesByTenant.mockResolvedValueOnce([
				other,
				agencyForSuicidePrevention
			]);
			rerender(selection(SOCIAL_COUNSELLING_TOPIC, onAgencyChange));
			await findByTestId('agency-2');

			// The list is on screen one effect before the choice is reported.
			await waitFor(() =>
				expect(onAgencyChange).toHaveBeenLastCalledWith(
					expect.objectContaining({ id: 1 })
				)
			);
		});

		it('says that the search failed instead of "no centre", and retries', async () => {
			apiGetAgenciesByTenant.mockRejectedValueOnce(
				new Error('CATCH_ALL')
			);
			const { findByRole, findByTestId, getByRole, queryByText } = render(
				selection(SUICIDE_PREVENTION_TOPIC)
			);

			expect((await findByRole('alert')).textContent).toContain(FAILED);
			expect(queryByText(NO_CENTRE)).toBeNull();

			apiGetAgenciesByTenant.mockResolvedValueOnce([
				agencyForSuicidePrevention
			]);
			fireEvent.click(getByRole('button', { name: RETRY }));

			await findByTestId('agency-1');
			expect(queryByText(FAILED)).toBeNull();
		});

		it('still reads the empty answer (204) as "no centre"', async () => {
			apiGetAgenciesByTenant.mockRejectedValueOnce(new Error('EMPTY'));
			const { findByText, queryByRole } = render(
				selection(SUICIDE_PREVENTION_TOPIC)
			);
			await findByText(NO_CENTRE);
			expect(queryByRole('alert')).toBeNull();
		});
	});
});
