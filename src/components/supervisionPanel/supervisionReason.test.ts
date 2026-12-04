import { describe, expect, it } from 'vite-plus/test';
import {
	describeSupervisionReason,
	pickSupervisionReasonEntry,
	STANDING_SUPERVISION_JUSTIFICATION
} from './supervisionReason';

describe('describeSupervisionReason', () => {
	it('has nothing to say without an assignment', () => {
		expect(describeSupervisionReason(undefined)).toBeNull();
		expect(describeSupervisionReason(null)).toBeNull();
		expect(describeSupervisionReason({})).toBeNull();
	});

	it('names the standing assignment instead of showing the internal constant', () => {
		expect(
			describeSupervisionReason({
				reasonCode: 'CLINICAL_OVERSIGHT',
				justification: STANDING_SUPERVISION_JUSTIFICATION,
				notes: `CLINICAL_OVERSIGHT: ${STANDING_SUPERVISION_JUSTIFICATION}`
			})
		).toEqual({ labelKey: 'supervision.reason.standing' });
	});

	it('recognises the standing assignment from legacy notes alone', () => {
		expect(
			describeSupervisionReason({
				notes: STANDING_SUPERVISION_JUSTIFICATION
			})
		).toEqual({ labelKey: 'supervision.reason.standing' });
	});

	it.each([
		['PEER_SUPPORT', 'supervision.reason.peerSupport'],
		['CLINICAL_OVERSIGHT', 'supervision.reason.clinicalOversight'],
		['SAFEGUARDING_U25', 'supervision.reason.safeguardingU25'],
		['TRAINING', 'supervision.reason.training']
	])('localises the ADR-008 reason %s', (reasonCode, labelKey) => {
		expect(
			describeSupervisionReason({
				reasonCode,
				justification: '  Fall stockt seit drei Wochen '
			})
		).toEqual({ labelKey, justification: 'Fall stockt seit drei Wochen' });
	});

	it('shows a person’s justification without a known code', () => {
		expect(
			describeSupervisionReason({
				reasonCode: 'SOMETHING_NEW',
				justification: 'Zweite Meinung'
			})
		).toEqual({ justification: 'Zweite Meinung' });
	});

	it('never falls back to the raw notes column', () => {
		expect(
			describeSupervisionReason({ notes: 'TRAINING: internal payload' })
		).toBeNull();
	});
});

describe('describeSupervisionReason — who sees the free text', () => {
	it('the counsellor gets the label only', () => {
		expect(
			describeSupervisionReason(
				{ reasonCode: 'TRAINING', justification: 'Einarbeitung Q1' },
				{ withJustification: false }
			)
		).toEqual({ labelKey: 'supervision.reason.training' });
	});

	it('the counsellor still sees the standing assignment', () => {
		expect(
			describeSupervisionReason(
				{ justification: STANDING_SUPERVISION_JUSTIFICATION },
				{ withJustification: false }
			)
		).toEqual({ labelKey: 'supervision.reason.standing' });
	});
});

describe('pickSupervisionReasonEntry', () => {
	const standing = {
		supervisorConsultantId: 'kc-mona',
		supervisorMatrixUserId: '@mona:oriso'
	};
	const adHoc = {
		supervisorConsultantId: 'kc-ned',
		supervisorMatrixUserId: '@ned:oriso'
	};

	it('a supervisor sees their own assignment', () => {
		expect(
			pickSupervisionReasonEntry({
				supervisors: [standing, adHoc],
				viewerUserId: 'kc-ned',
				isSupervisor: true,
				counterpartMatrixUserId: '@bart:oriso'
			})
		).toBe(adHoc);
	});

	it('the counsellor sees the reason of the supervisor the header names', () => {
		expect(
			pickSupervisionReasonEntry({
				supervisors: [standing, adHoc],
				viewerUserId: 'kc-bart',
				isSupervisor: false,
				counterpartMatrixUserId: '@ned:oriso'
			})
		).toBe(adHoc);
	});

	it('falls back to the first assignment when the header names nobody yet', () => {
		expect(
			pickSupervisionReasonEntry({
				supervisors: [standing, adHoc],
				viewerUserId: 'kc-bart',
				isSupervisor: false,
				counterpartMatrixUserId: undefined
			})
		).toBe(standing);
	});
});
