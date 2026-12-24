// @vitest-environment oriso-jsdom
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vite-plus/test';
import { useSupervisionPeople } from './useSupervisionPeople';

const MONA = '@mona.simpson_at_trail.ist:example.org';
const GONE = '@gone_at_trail.ist:example.org';
const BART = '@bart_at_trail.ist:example.org';

vi.mock('react-i18next', () => {
	const t = (key: string) => key;
	return { useTranslation: () => ({ t }) };
});
vi.mock('../../api/apiGetAgencyConsultantList', () => ({
	apiGetAgencyConsultantList: vi.fn(async () => [
		{
			consultantId: 'mona',
			matrixUserId: '@mona.simpson_at_trail.ist:example.org',
			firstName: 'Mona',
			lastName: 'Simpson',
			displayName: '',
			username: 'mona.simpson@trail.ist'
		}
	])
}));

afterEach(cleanup);

const formerAuthors = [MONA, GONE, BART];
const supervisors: [] = [];
const consultant = {
	id: 'bart',
	matrixUserId: BART,
	internalName: 'Bart Simpson'
};

it('names former supervisors from the roster and a deleted one by role only', async () => {
	const { result } = renderHook(() =>
		useSupervisionPeople({
			enabled: true,
			agencyId: 1,
			consultant,
			supervisors,
			formerAuthors
		})
	);

	await waitFor(() =>
		expect(result.current.get(MONA)?.name).toBe('Mona Simpson')
	);
	expect(result.current.get(GONE)?.name).toBe(
		'groupChat.info.subscribers.role.supervisor'
	);
	expect(result.current.get(BART)).toMatchObject({
		name: 'Bart Simpson',
		role: 'consultant'
	});
});
