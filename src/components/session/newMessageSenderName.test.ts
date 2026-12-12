// @vitest-environment node
import { describe, expect, it, vi } from 'vite-plus/test';
import { newMessageSenderName } from './newMessageSenderName';

vi.mock('../../globalState', () => ({
	AUTHORITIES: {},
	hasUserAuthority: () => false
}));

const ASKER_ID = '@enc.mfxg63s7gi3q:matrix.example.org';
const COUNSELLOR_ID = '@counsellor.login42:matrix.example.org';
const translate = (key: string) => `<${key}>`;

const session = (overrides: Record<string, unknown> = {}) => ({
	isGroup: false,
	user: { username: 'kaefer_toni_8086', displayName: 'Harbour Lights' },
	consultant: { username: 'counsellor.login42', displayName: '' },
	item: {
		askerMatrixUserId: ASKER_ID,
		consultantMatrixUserId: COUNSELLOR_ID
	},
	...overrides
});

const name = (
	sender: { userId: string; displayName: string; username: string },
	options: { viewerIsAsker: boolean; askerDeleted?: boolean },
	sessionOverrides: Record<string, unknown> = {}
) =>
	newMessageSenderName({
		sender: sender as any,
		session: session(sessionOverrides),
		viewerIsAsker: options.viewerIsAsker,
		askerDeleted: options.askerDeleted ?? false,
		translate
	});

describe('newMessageSenderName', () => {
	it('names the session asker by the session alias', () => {
		expect(
			name(
				{
					userId: ASKER_ID,
					displayName: 'kaefer_toni_8086',
					username: 'kaefer_toni_8086'
				},
				{ viewerIsAsker: false }
			)
		).toBe('Harbour Lights');
	});

	it('names a deleted guest as deleted', () => {
		expect(
			name(
				{ userId: ASKER_ID, displayName: 'Toni', username: 'toni' },
				{ viewerIsAsker: false, askerDeleted: true }
			)
		).toBe('<temporaryAccount.deletedGuest>');
	});

	it('never reads a counsellor’s login to an advice seeker', () => {
		expect(
			name(
				{
					userId: COUNSELLOR_ID,
					displayName: 'counsellor.login42',
					username: 'counsellor.login42'
				},
				{ viewerIsAsker: true }
			)
		).toBe('<consultant.label>');
	});

	it('reads the counsellor’s public name to an advice seeker', () => {
		expect(
			name(
				{
					userId: COUNSELLOR_ID,
					displayName: 'counsellor.login42',
					username: 'counsellor.login42'
				},
				{ viewerIsAsker: true },
				{
					consultant: {
						username: 'counsellor.login42',
						displayName: 'Frau Berg'
					}
				}
			)
		).toBe('Frau Berg');
	});

	it('decodes an encoded group member name instead of reading it out', () => {
		const spoken = name(
			{
				userId: '@enc.mfxg63s7gi3q:matrix.example.org',
				displayName: '',
				username: 'enc.mfxg63s7gi3q'
			},
			{ viewerIsAsker: false },
			{ isGroup: true, item: { moderators: [] } }
		);
		expect(spoken.startsWith('enc.')).toBe(false);
	});
});
