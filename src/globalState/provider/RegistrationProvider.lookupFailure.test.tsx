// @vitest-environment oriso-jsdom
/**
 * #2588: a centre or topic lookup that fails while the registration draft is
 * restored must not erase that choice from the draft; a later reload restores
 * it. A centre the service reports as gone is still dropped.
 */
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
	RegistrationProvider,
	registrationSessionStorageKey
} from './RegistrationProvider';
import { UrlParamsContext } from './UrlParamsProvider';
import { apiGetTopicById } from '../../api/apiGetTopicId';
import { apiGetAgencyById, apiGetConsultingType } from '../../api';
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
	() => ({
		AgencySelection: () => null
	})
);
vi.mock('../../components/registration/accountData/AccountData', () => ({
	AccountData: () => null
}));

const AGENCY_ID = 1;
const TOPIC_ID = 3;
const draft = {
	agencyId: AGENCY_ID,
	agencyConsultingType: 2,
	mainTopicId: TOPIC_ID,
	zipcode: '10115'
};

// SAFETY: the provider reads only id, name and consultingType of a centre.
const centre = {
	id: AGENCY_ID,
	name: 'Counselling centre',
	consultingType: 1
} as never;

const Probe = () => {
	const { registrationData, updateRegistrationData } =
		useContext(RegistrationContext);
	return (
		<>
			<span data-testid="agency">
				{registrationData?.agency?.id ?? 'none'}
			</span>
			<span data-testid="consulting-type">
				{registrationData?.agency?.consultingType ?? 'none'}
			</span>
			<button
				type="button"
				onClick={() => updateRegistrationData({ agency: undefined })}
			>
				Clear centre
			</button>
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

const stored = () =>
	JSON.parse(sessionStorage.getItem(registrationSessionStorageKey) || '{}');

describe('RegistrationProvider: a failed lookup while the draft is restored (#2588)', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		sessionStorage.setItem(
			registrationSessionStorageKey,
			JSON.stringify(draft)
		);
		vi.mocked(getUrlParameter).mockReturnValue(null);
		// SAFETY: the provider reads only the id of the consulting type.
		vi.mocked(apiGetConsultingType).mockResolvedValue({ id: 2 } as never);
		// SAFETY: the provider reads only the id of a restored topic.
		vi.mocked(apiGetTopicById).mockResolvedValue({
			id: TOPIC_ID,
			name: 'Debts'
		} as never);
	});

	afterEach(() => {
		cleanup();
		sessionStorage.clear();
	});

	it('keeps the centre and counselling type, and a later reload restores them', async () => {
		vi.mocked(apiGetAgencyById).mockRejectedValueOnce(
			new Error('CATCH_ALL')
		);
		const outage = renderProvider();

		await screen.findByTestId('agency');
		expect(apiGetAgencyById).toHaveBeenCalledWith(AGENCY_ID, false, true);
		expect(screen.getByTestId('agency').textContent).toBe('none');
		expect(stored()).toEqual(draft);

		outage.unmount();
		vi.mocked(apiGetAgencyById).mockResolvedValueOnce(centre);
		renderProvider();

		await waitFor(() => {
			expect(screen.getByTestId('agency').textContent).toBe(
				`${AGENCY_ID}`
			);
			expect(screen.getByTestId('consulting-type').textContent).toBe('2');
		});
		expect(stored()).toEqual(draft);
	});

	it('drops a centre the service reports as gone', async () => {
		vi.mocked(apiGetAgencyById).mockResolvedValueOnce(null);
		renderProvider();

		await screen.findByTestId('agency');
		await waitFor(() => expect(stored().agencyId).toBeUndefined());
		expect(stored().agencyConsultingType).toBeUndefined();
		expect(stored().mainTopicId).toBe(TOPIC_ID);
	});

	it('lets a new choice replace the centre it could not look up', async () => {
		vi.mocked(apiGetAgencyById).mockRejectedValueOnce(
			new Error('CATCH_ALL')
		);
		renderProvider();

		fireEvent.click(
			await screen.findByRole('button', { name: 'Clear centre' })
		);

		await waitFor(() => expect(stored().agencyId).toBeUndefined());
		expect(stored().agencyConsultingType).toBeUndefined();
	});

	it('finishes loading and keeps the topic when the topic lookup fails', async () => {
		vi.mocked(apiGetTopicById).mockRejectedValueOnce(
			new Error('CATCH_ALL')
		);
		vi.mocked(apiGetAgencyById).mockResolvedValueOnce(centre);
		renderProvider();

		expect((await screen.findByTestId('agency')).textContent).toBe(
			`${AGENCY_ID}`
		);
		expect(stored()).toEqual(draft);
	});
});
