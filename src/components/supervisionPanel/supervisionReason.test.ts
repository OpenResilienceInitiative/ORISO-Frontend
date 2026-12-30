import { describe, expect, it } from 'vite-plus/test';
import {
	describeSupervisionReason,
	supervisionPanelChrome,
	supervisionReasonForViewer,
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

describe('supervisionReasonForViewer — only the supervisor sees the reason', () => {
	const mona = {
		supervisorConsultantId: 'kc-mona',
		reasonCode: 'SAFEGUARDING_U25',
		justification: 'Vier-Augen-Prinzip'
	};
	const ned = {
		supervisorConsultantId: 'kc-ned',
		reasonCode: 'TRAINING',
		justification: STANDING_SUPERVISION_JUSTIFICATION
	};

	it('a counsellor sees nothing — not even the classification', () => {
		expect(
			supervisionReasonForViewer({
				supervisors: [mona, ned],
				viewerUserId: 'kc-bart',
				isSupervisor: false
			})
		).toBeNull();
	});

	it('a supervisor sees the reason of their own assignment', () => {
		expect(
			supervisionReasonForViewer({
				supervisors: [mona, ned],
				viewerUserId: 'kc-mona',
				isSupervisor: true
			})
		).toEqual({
			labelKey: 'supervision.reason.safeguardingU25',
			justification: 'Vier-Augen-Prinzip'
		});
		expect(
			supervisionReasonForViewer({
				supervisors: [mona, ned],
				viewerUserId: 'kc-ned',
				isSupervisor: true
			})
		).toEqual({ labelKey: 'supervision.reason.standing' });
	});

	it('never another supervisor’s reason', () => {
		expect(
			supervisionReasonForViewer({
				supervisors: [ned],
				viewerUserId: 'kc-mona',
				isSupervisor: true
			})
		).toBeNull();
	});
});

describe('supervisionPanelChrome — the banner is gone, the reason is in the pennant', () => {
	const standing = {
		supervisorConsultantId: 'kc-mona',
		reasonCode: 'CLINICAL_OVERSIGHT',
		justification: STANDING_SUPERVISION_JUSTIFICATION,
		notes: `CLINICAL_OVERSIGHT: ${STANDING_SUPERVISION_JUSTIFICATION}`
	};

	it('supervisor with messages: no banner at all, reason for the pennant', () => {
		expect(
			supervisionPanelChrome({
				supervisors: [standing],
				supervisorsSessionId: 601,
				activeSessionId: 601,
				viewerUserId: 'kc-mona',
				isSupervisor: true,
				messageCount: 3
			})
		).toEqual({
			banner: null,
			reason: { labelKey: 'supervision.reason.standing' }
		});
	});

	it('supervisor in an empty room: only the start-chat hint', () => {
		expect(
			supervisionPanelChrome({
				supervisors: [standing],
				supervisorsSessionId: 601,
				activeSessionId: 601,
				viewerUserId: 'kc-mona',
				isSupervisor: true,
				messageCount: 0
			}).banner
		).toBe('startChat');
	});

	it('counsellor: neither a banner nor a reason', () => {
		expect(
			supervisionPanelChrome({
				supervisors: [standing],
				supervisorsSessionId: 601,
				activeSessionId: 601,
				viewerUserId: 'kc-bart',
				isSupervisor: false,
				messageCount: 0
			})
		).toEqual({ banner: null, reason: null });
	});

	it('never shows the previous case’s reason while the new case is still looked up', () => {
		expect(
			supervisionPanelChrome({
				supervisors: [standing],
				supervisorsSessionId: 601,
				activeSessionId: 602,
				viewerUserId: 'kc-mona',
				isSupervisor: true,
				messageCount: 3
			}).reason
		).toBeNull();
		expect(
			supervisionPanelChrome({
				supervisors: [standing],
				supervisorsSessionId: undefined,
				activeSessionId: 602,
				viewerUserId: 'kc-mona',
				isSupervisor: true,
				messageCount: 3
			}).reason
		).toBeNull();
	});
});
