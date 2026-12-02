// @vitest-environment oriso-jsdom
import * as React from 'react';
import {
	cleanup,
	fireEvent,
	render as renderUI,
	screen,
	waitFor,
	within
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { CaseHandoverConsentCard } from './CaseHandoverClientCards';
import { CaseHandoverInformationalBody } from './CaseHandoverInformationalBody';
import { UserDataContext } from '../../globalState/context/UserDataContext';
import type { UserDataInterface } from '../../globalState/interfaces/UserDataInterface';
vi.hoisted(() => {
	HTMLCanvasElement.prototype.getContext = (() => ({
		fillStyle: '',
		fillRect() {}
	})) as unknown as typeof HTMLCanvasElement.prototype.getContext;
});
// The scoped preference dialog now shares the real notification continuation.
vi.mock('lottie-web', () => ({
	default: {
		loadAnimation: () => ({
			destroy() {},
			addEventListener() {},
			play() {},
			stop() {}
		})
	}
}));
vi.mock('../../api/apiCaseHandover', async (original) => ({
	...(await original<typeof import('../../api/apiCaseHandover')>()),
	apiGetCaseHandoverConsentPreference: vi.fn(async (sessionId: number) => ({
		sessionId,
		alwaysAskBeforeAdditionalAccess: false
	}))
}));
const render = (ui: React.ReactElement) =>
	renderUI(
		<UserDataContext.Provider
			value={{
				userData: { userId: 'asker-dialog-test' } as UserDataInterface,
				reloadUserData: async () =>
					({ userId: 'asker-dialog-test' }) as UserDataInterface,
				setUserData: () => {}
			}}
		>
			{ui}
		</UserDataContext.Provider>
	);

// The shared Button atom imports this constant through Overlay's canvas renderer.
vi.mock('../overlay/Overlay', () => ({ OVERLAY_RESET_TIME: 10000 }));

vi.mock('react-i18next', () => {
	const catalogue: Record<string, string> = {
		'caseHandover.consent.sender': 'Carimat',
		'caseHandover.consent.senderRole': 'Quick Guide',
		'caseHandover.consent.title':
			'A counsellor requested access to this conversation',
		'caseHandover.consent.copy':
			'Please approve or decline the request to continue the handover.',
		'caseHandover.consent.approve': 'Approve access',
		'caseHandover.consent.decline': 'Decline access',
		'caseHandover.consent.optOut.title': 'Privacy notice for case handover',
		'caseHandover.consent.optOut.prompt':
			'Please read the information and then make your decision.',
		'caseHandover.consent.optOut.copy':
			'For the case handover, another counsellor from the same counselling centre may temporarily read this conversation. This processes personal data contained in the consultation. Your current counsellor remains responsible for you.',
		'caseHandover.consent.optOut.revocationCopy':
			'By turning on the switch, you consent to the temporary access and the data processing required for it. You may withdraw your consent at any time; active access then ends immediately. Your consultation continues either way.',
		'caseHandover.consent.optOut.switchLabel':
			'I consent to data processing for this case handover',
		'message.menu.open': 'More options',
		'message.deliveryStatus.sent': 'sent'
	};
	const t = (key: string) => catalogue[key] ?? key;
	return {
		useTranslation: () => ({ t })
	};
});

afterEach(cleanup);

const confirmAlwaysAsk = () =>
	fireEvent.click(
		within(screen.getByRole('dialog')).getByRole('button', {
			name: 'caseHandover.alwaysAskConfirm.confirm'
		})
	);

describe('CaseHandoverConsentCard', () => {
	it('opens an optional information dialog without deciding the request', () => {
		const approve = vi.fn();
		const decline = vi.fn();
		render(
			<CaseHandoverConsentCard onApprove={approve} onDecline={decline} />
		);
		fireEvent.click(
			screen.getByRole('button', {
				name: 'caseHandover.consent.info.more'
			})
		);
		expect(screen.getByRole('dialog')).toBeTruthy();
		fireEvent.click(screen.getByTestId('m3-dialog-close'));
		expect(approve).not.toHaveBeenCalled();
		expect(decline).not.toHaveBeenCalled();
	});

	it('keeps notification setup actionable without putting a current-request decision in the optional overview', async () => {
		const approve = vi.fn();
		const setup = vi.fn();
		render(
			<CaseHandoverConsentCard
				onApprove={approve}
				onDecline={vi.fn()}
				onSetupNotifications={setup}
			/>
		);
		fireEvent.click(
			screen.getByRole('button', {
				name: 'caseHandover.consent.info.more'
			})
		);
		const dialog = within(screen.getByRole('dialog'));
		expect(
			dialog.getByText('caseHandover.consent.info.description')
		).toBeTruthy();
		expect(dialog.queryByRole('switch')).toBeNull();
		expect(approve).not.toHaveBeenCalled();
		fireEvent.click(
			dialog.getByRole('button', {
				name: 'caseHandover.consent.info.notificationsAction'
			})
		);
		expect(setup).toHaveBeenCalledOnce();
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
	});

	it('keeps the consent explanation and icon actions inside one Carimat message bubble', () => {
		render(
			<CaseHandoverConsentCard
				onApprove={() => {}}
				onDecline={() => {}}
				timestamp="12:54"
			/>
		);

		expect(screen.getByText('Carimat')).toBeTruthy();
		expect(screen.getByText('Quick Guide')).toBeTruthy();
		const bubble = screen
			.getByRole('button', { name: 'Approve access' })
			.closest('.carimatMessageFrame__bubble');
		expect(bubble).toBeTruthy();
		expect(
			bubble?.contains(
				screen.getByText(
					'Please approve or decline the request to continue the handover.'
				)
			)
		).toBe(true);
		expect(
			bubble?.contains(
				screen.getByRole('group', {
					name: 'A counsellor requested access to this conversation'
				})
			)
		).toBe(true);
		expect(bubble?.contains(screen.getByText('12:54'))).toBe(true);
		expect(bubble?.querySelector('.buttonGroup__badge')).toBeNull();
		expect(
			bubble?.querySelectorAll(
				'.buttonGroup > .buttonGroup__track > .buttonGroup__item > .buttonGroup__icon'
			)
		).toHaveLength(2);
	});

	it('renders the active-access decision as a privacy notice with the standard default-on switch', () => {
		const onApprove = vi.fn();
		const onDecline = vi.fn();
		render(
			<CaseHandoverConsentCard
				mode="OPT_OUT"
				onApprove={onApprove}
				onDecline={onDecline}
			/>
		);

		expect(
			screen.getByText('Privacy notice for case handover')
		).toBeTruthy();
		expect(
			screen.getByText(
				'Please read the information and then make your decision.'
			)
		).toBeTruthy();
		const optOutSwitch = screen.getByRole('switch', {
			name: 'I consent to data processing for this case handover'
		}) as HTMLInputElement;
		expect(optOutSwitch.checked).toBe(true);
		expect(
			screen.queryByRole('button', { name: 'Approve access' })
		).toBeNull();

		fireEvent.click(optOutSwitch);
		confirmAlwaysAsk();
		expect(onDecline).toHaveBeenCalledOnce();
		expect(onApprove).not.toHaveBeenCalled();
	});

	/* Product owner, 2 Dec 2026: switching the opt-out off means deciding
	   every handover oneself, which can delay the counselling when the
	   counsellor is absent. Ask first; "Abbrechen" leaves the switch on. */
	it('asks before switching the opt-out off and keeps it on when cancelled', async () => {
		const onDecline = vi.fn();
		render(
			<CaseHandoverConsentCard
				mode="OPT_OUT"
				onApprove={() => {}}
				onDecline={onDecline}
			/>
		);
		const optOutSwitch = screen.getByRole('switch', {
			name: 'I consent to data processing for this case handover'
		}) as HTMLInputElement;

		fireEvent.click(optOutSwitch);

		const dialog = screen.getByRole('dialog', {
			name: /caseHandover\.alwaysAskConfirm\.title/
		});
		expect(
			within(dialog).getByText(
				'caseHandover.alwaysAskConfirm.description'
			)
		).toBeTruthy();
		expect(onDecline).not.toHaveBeenCalled();
		expect(optOutSwitch.checked).toBe(true);

		fireEvent.click(
			within(dialog).getByRole('button', { name: 'app.cancel' })
		);
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
		expect(onDecline).not.toHaveBeenCalled();
		expect(optOutSwitch.checked).toBe(true);
	});

	it('switches the opt-out off only after "Ja, jedes Mal fragen"', () => {
		const onDecline = vi.fn();
		render(
			<CaseHandoverConsentCard
				mode="OPT_OUT"
				onApprove={() => {}}
				onDecline={onDecline}
			/>
		);
		const optOutSwitch = screen.getByRole('switch') as HTMLInputElement;

		fireEvent.click(optOutSwitch);
		confirmAlwaysAsk();

		expect(onDecline).toHaveBeenCalledOnce();
		expect(optOutSwitch.checked).toBe(false);
	});

	it('keeps informational mode read-only and a controlled decision unchanged on failure', async () => {
		const approve = vi.fn();
		const decline = vi.fn();
		const { rerender } = render(
			<CaseHandoverConsentCard
				mode="NONE"
				onApprove={approve}
				onDecline={decline}
			/>
		);
		expect(screen.queryByRole('switch')).toBeNull();
		expect(screen.queryByRole('group')).toBeNull();
		rerender(
			<CaseHandoverConsentCard
				mode="OPT_OUT"
				consentGranted
				onApprove={approve}
				onDecline={decline}
				error="Save failed"
			/>
		);
		fireEvent.click(screen.getByRole('switch'));
		confirmAlwaysAsk();
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
		expect(decline).toHaveBeenCalledOnce();
		expect((screen.getByRole('switch') as HTMLInputElement).checked).toBe(
			true
		);
		expect(screen.getByRole('alert').textContent).toBe('Save failed');
	});

	it('flips the consent switch to off when the client withdraws consent', async () => {
		render(
			<CaseHandoverConsentCard
				mode="OPT_OUT"
				onApprove={() => {}}
				onDecline={() => {}}
			/>
		);

		const optOutSwitch = screen.getByRole('switch', {
			name: 'I consent to data processing for this case handover'
		}) as HTMLInputElement;
		expect(optOutSwitch.checked).toBe(true);

		fireEvent.click(optOutSwitch);
		confirmAlwaysAsk();
		expect(optOutSwitch.checked).toBe(false);
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

		fireEvent.click(optOutSwitch);
		expect(screen.queryByRole('dialog')).toBeNull();
		expect(optOutSwitch.checked).toBe(true);
	});
});

/* A counsellor may now take back their own access request (PULL) while the
   advice seeker's consent is pending (UserService: WITHDRAWN with audit
   outcome ACCESS_REQUEST_WITHDRAWN; the advice seeker's status carries no
   direction). The advice seeker reads a neutral line, not the generic
   "request complete" or an offer wording. */
describe('a withdrawn access request on the advice seeker card', () => {
	it('says nothing changes for the advice seeker', () => {
		render(
			<CaseHandoverConsentCard
				status="WITHDRAWN"
				auditOutcome="ACCESS_REQUEST_WITHDRAWN"
				onApprove={() => {}}
				onDecline={() => {}}
			/>
		);
		expect(screen.getByRole('status').textContent).toBe(
			'caseHandover.consent.info.requestWithdrawn'
		);
		expect(
			screen.queryByRole('button', { name: 'Approve access' })
		).toBeNull();
	});

	it('keeps the generic closed line for a withdrawn offer', () => {
		render(
			<CaseHandoverConsentCard
				status="WITHDRAWN"
				auditOutcome="OFFER_WITHDRAWN"
				onApprove={() => {}}
				onDecline={() => {}}
			/>
		);
		expect(screen.getByRole('status').textContent).toBe(
			'caseHandover.consent.info.closed'
		);
	});
});

describe('persisted informational handover body', () => {
	it('retains completed takeover copy and keeps future preference separate from the completed grant', async () => {
		const setup = vi.fn();
		render(
			<CaseHandoverInformationalBody
				description="The counsellor has taken over."
				sessionId={42}
				onSetupNotifications={setup}
			/>
		);
		expect(screen.getByText('The counsellor has taken over.')).toBeTruthy();
		expect(screen.queryByRole('dialog')).toBeNull();
		expect(setup).not.toHaveBeenCalled();
		fireEvent.click(
			screen.getByRole('button', {
				name: 'caseHandover.consent.info.more'
			})
		);
		const dialog = within(screen.getByRole('dialog'));
		expect((await dialog.findByRole('switch')).matches(':checked')).toBe(
			false
		);
		expect(
			dialog.queryByRole('button', { name: 'Approve access' })
		).toBeNull();
		fireEvent.click(
			dialog.getByRole('button', {
				name: 'caseHandover.consent.info.notificationsAction'
			})
		);
		expect(setup).toHaveBeenCalledOnce();
	});
	it('does not offer notification setup when no channel is allowed', () => {
		render(
			<CaseHandoverInformationalBody
				description="Temporary access granted."
				sessionId={42}
			/>
		);
		fireEvent.click(
			screen.getByRole('button', {
				name: 'caseHandover.consent.info.more'
			})
		);
		expect(
			within(screen.getByRole('dialog')).queryByRole('button', {
				name: 'caseHandover.consent.info.notificationsAction'
			})
		).toBeNull();
	});
});
