// @vitest-environment oriso-jsdom
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vite-plus/test';
import { useSupervisionPeople } from './useSupervisionPeople';

const MONA = '@mona.simpson_at_trail.ist:example.org';
const GONE = '@gone_at_trail.ist:example.org';
const BLANK = '@blank_at_trail.ist:example.org';
const LOGIN = '@login_at_trail.ist:example.org';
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
		},
		{
			consultantId: 'blank',
			matrixUserId: '@blank_at_trail.ist:example.org',
			firstName: '',
			lastName: ' ',
			displayName: '',
			username: 'blank'
		},
		{
			consultantId: 'login',
			matrixUserId: '@login_at_trail.ist:example.org',
			firstName: '',
			lastName: '',
			displayName: 'login-name',
			username: 'login-name'
		}
	])
}));

afterEach(cleanup);

const formerAuthors = [MONA, GONE, BLANK, LOGIN, BART];
const supervisors: [] = [];
const consultant = {
	id: 'bart',
	matrixUserId: BART,
	internalName: 'Bart Simpson'
};

it('names former supervisors from the roster, and by role without a name there', async () => {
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
	[GONE, BLANK, LOGIN].forEach((userId) =>
		expect(result.current.get(userId)?.name).toBe(
			'groupChat.info.subscribers.role.supervisor'
		)
	);
	expect(result.current.get(BART)).toMatchObject({
		name: 'Bart Simpson',
		role: 'consultant'
	});
});
