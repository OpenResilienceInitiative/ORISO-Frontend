import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiServerSettings } from '../../../api/apiServerSettings';
import { setAppConfig } from '../../../utils/appConfig';
import { callKeyRotationParams } from './callKeyRotation';

vi.mock('../../../api/apiServerSettings', () => ({
	apiServerSettings: vi.fn()
}));

afterEach(() => {
	setAppConfig(null);
	vi.resetAllMocks();
	vi.useRealTimers();
});

const loadedAtStart = {
	useApiClusterSettings: true,
	callKeyRotation: 'LEAVE',
	callKeyRotationJoinLimit: '10'
} as never;

describe('callKeyRotationParams', () => {
	it('uses the choice the platform admin made after the app loaded', async () => {
		setAppConfig(loadedAtStart);
		vi.mocked(apiServerSettings).mockResolvedValue({
			callKeyRotation: { value: 'JOIN_AND_LEAVE' },
			callKeyRotationJoinLimit: { value: '25' }
		} as never);

		expect(await callKeyRotationParams()).toEqual({
			orisoKeyRotation: 'JOIN_AND_LEAVE',
			orisoKeyRotationJoinLimit: '25'
		});
	});

	it('sends no group size when the admin switched it off', async () => {
		setAppConfig(loadedAtStart);
		vi.mocked(apiServerSettings).mockResolvedValue({
			callKeyRotationJoinLimit: { value: '0' }
		} as never);

		expect(await callKeyRotationParams()).toEqual({
			orisoKeyRotation: 'LEAVE'
		});
	});

	it('keeps the values from the start when the settings cannot be read', async () => {
		setAppConfig(loadedAtStart);
		vi.mocked(apiServerSettings).mockRejectedValue(new Error('down'));

		expect(await callKeyRotationParams()).toEqual({
			orisoKeyRotation: 'LEAVE',
			orisoKeyRotationJoinLimit: '10'
		});
	});

	it('does not hold the call up for a slow settings service', async () => {
		vi.useFakeTimers();
		setAppConfig(loadedAtStart);
		vi.mocked(apiServerSettings).mockReturnValue(new Promise(() => {}));

		const params = callKeyRotationParams();
		await vi.advanceTimersByTimeAsync(2000);

		expect(await params).toHaveProperty('orisoKeyRotation', 'LEAVE');
	});

	it('leaves the address alone where nothing is set', async () => {
		setAppConfig({} as never);

		expect(await callKeyRotationParams()).toEqual({});
		expect(apiServerSettings).not.toHaveBeenCalled();
	});
});
