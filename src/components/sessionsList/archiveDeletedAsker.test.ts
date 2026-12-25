// @vitest-environment oriso-jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { DELETED_ASKER_ARCHIVED_EVENT } from './deletedAskerPath';

const put = vi.fn();
vi.mock('../../api/apiPutDeletedAskerArchive', () => ({
	apiPutDeletedAskerArchive: (id: number) => put(id)
}));

const { archiveDeletedAsker } = await import('./archiveDeletedAsker');

afterEach(() => put.mockReset());

describe('archiveDeletedAsker', () => {
	it('archives the former session and tells the list to reload', async () => {
		put.mockResolvedValue(undefined);
		const heard = vi.fn();
		window.addEventListener(DELETED_ASKER_ARCHIVED_EVENT, heard);

		await archiveDeletedAsker(42);

		window.removeEventListener(DELETED_ASKER_ARCHIVED_EVENT, heard);
		expect(put).toHaveBeenCalledWith(42);
		expect(heard).toHaveBeenCalledTimes(1);
		expect((heard.mock.calls[0][0] as CustomEvent).detail).toEqual({
			formerSessionId: 42
		});
	});

	it('rejects and stays quiet when the server refuses', async () => {
		put.mockRejectedValue(new Error('404'));
		const heard = vi.fn();
		window.addEventListener(DELETED_ASKER_ARCHIVED_EVENT, heard);

		await expect(archiveDeletedAsker(42)).rejects.toThrow('404');

		window.removeEventListener(DELETED_ASKER_ARCHIVED_EVENT, heard);
		expect(heard).not.toHaveBeenCalled();
	});
});
