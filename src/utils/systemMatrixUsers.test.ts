import { describe, it, expect } from 'vite-plus/test';
import {
	LEGACY_MATRIX_HOMESERVER_SUFFIX,
	isSystemMatrixUser,
	isTechnicalMatrixUser
} from './systemMatrixUsers';

describe('LEGACY_MATRIX_HOMESERVER_SUFFIX', () => {
	it('names the pre-ADR-005 Caritas homeserver suffix', () => {
		// A rename would silently un-filter every legacy account in older-provisioned
		// rooms, so this asserts the exact value rather than a shape. The suffix is
		// the homeserver half of an MXID (`@localpart:homeserver`).
		expect(LEGACY_MATRIX_HOMESERVER_SUFFIX).toBe(':caritas.local');
	});
});

describe('isSystemMatrixUser', () => {
	it('filters the app system-notice sender', () => {
		expect(isSystemMatrixUser('@system:matrix.example.org')).toBe(true);
		expect(isSystemMatrixUser('@system-broadcast:matrix.example.org')).toBe(
			true
		);
	});

	it('filters the legacy notification sender', () => {
		expect(isSystemMatrixUser('@notification:caritas.local')).toBe(true);
		expect(isSystemMatrixUser('@system:caritas.local')).toBe(true);
	});

	it('lets people on a server still named caritas.local through (#2830)', () => {
		// Staging's server_name is caritas.local: a suffix filter hid both
		// staff members of a supervision room and disabled its calls.
		expect(isSystemMatrixUser('@mona.simpson:caritas.local')).toBe(false);
		expect(isSystemMatrixUser('@bettina.berg:caritas.local')).toBe(false);
		expect(
			isSystemMatrixUser('@enc.onxw43tfnzrgy5lnmvptiny.:caritas.local')
		).toBe(false);
	});

	it('lets a human counsellor or advice seeker through', () => {
		expect(isSystemMatrixUser('@counsellor-42:matrix.example.org')).toBe(
			false
		);
		expect(isSystemMatrixUser('@asker-abc123:matrix.example.org')).toBe(
			false
		);
	});

	it('is false for null, undefined and empty user IDs', () => {
		expect(isSystemMatrixUser(null)).toBe(false);
		expect(isSystemMatrixUser(undefined)).toBe(false);
		expect(isSystemMatrixUser('')).toBe(false);
	});

	it('does not filter agency-service bots — that pattern belongs to callers', () => {
		// The agency-service filter is domain-specific to a couple of composers;
		// keeping it out of this helper keeps callers free to combine checks
		// rather than baking every domain rule in here.
		expect(isSystemMatrixUser('@agency-7-service:matrix.example.org')).toBe(
			false
		);
	});
});

describe('isTechnicalMatrixUser', () => {
	it.each([
		'@system:matrix.example',
		'@system-broadcast:matrix.example',
		'@notification:caritas.local',
		'@group-chat-system-40:matrix.example',
		'@group-chat-system-40:caritas.local',
		'@agency-12-service:caritas.local',
		'@agency-12-service:matrix.example',
		'group-chat-system',
		'group-chat-system-40',
		'group-chat-system-default',
		'@group-chat-system:predev.oriso.org',
		'@group-chat-system-default:dev.oriso.org'
	])(
		'excludes reserved technical identity %s from people lists',
		(userId) => {
			expect(isTechnicalMatrixUser(userId)).toBe(true);
		}
	);

	it.each([
		null,
		undefined,
		'',
		'@bart:matrix.example',
		'@my-group-chat-system-40:matrix.example',
		'@group-chat-system-40-person:matrix.example',
		'@agency-12-service-user:matrix.example',
		'@agency-help-service:matrix.example',
		'group-chat-systematic',
		'@group-chat-systematic:dev.oriso.org',
		'@bart:group-chat-system-40.example.org',
		'bart-group-chat-system-40'
	])('preserves human identities and empty values: %s', (userId) => {
		expect(isTechnicalMatrixUser(userId)).toBe(false);
	});

	it('does not change the legacy system predicate for service accounts', () => {
		expect(isSystemMatrixUser('@group-chat-system-40:matrix.example')).toBe(
			false
		);
		expect(isSystemMatrixUser('@agency-12-service:matrix.example')).toBe(
			false
		);
	});
});
