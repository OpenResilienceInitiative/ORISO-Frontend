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
const withUser = (ui: React.ReactElement) => (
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
const render = (ui: React.ReactElement) => renderUI(withUser(ui));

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

/* The per-request switch objects to this one handover; it promises nothing
   about later ones (Codex on #2708) — that is the standing preference's job. */
const confirmObjection = () =>
	fireEvent.click(
		within(screen.getByRole('dialog')).getByRole('button', {
			name: 'caseHandover.objectConfirm.confirm'
		})
	);

describe('CaseHandoverConsentCard', () => {
	it('asks to take the case over in a Teamberatung case (FE#2494 *4)', () => {
		const approve = vi.fn();
		const decline = vi.fn();
		render(
			<CaseHandoverConsentCard
				takeover
				onApprove={approve}
				onDecline={decline}
			/>
		);
		expect(
			screen.getAllByText('caseHandover.consent.takeover.title').length
		).toBeGreaterThan(0);
		expect(
			screen.queryByText(
				'A counsellor requested access to this conversation'
			)
		).toBeNull();
		fireEvent.click(
			screen.getByRole('button', {
				name: /caseHandover.consent.takeover.approve/
			})
		);
		expect(approve).toHaveBeenCalledTimes(1);
		fireEvent.click(
			screen.getByRole('button', {
				name: /caseHandover.consent.takeover.decline/
			})
		);
		expect(decline).toHaveBeenCalledTimes(1);
	});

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
		const dialog = within(screen.getByRole('dialog'));
		expect(
			dialog.getByText('caseHandover.consent.info.OPT_IN')
		).toBeTruthy();
		fireEvent.click(screen.getByTestId('m3-dialog-close'));
		expect(approve).not.toHaveBeenCalled();
		expect(decline).not.toHaveBeenCalled();
	});

	it('explains that declining a takeover preserves ownership and existing read access', () => {
		render(
			<CaseHandoverConsentCard
				takeover
				onApprove={vi.fn()}
				onDecline={vi.fn()}
			/>
		);
		fireEvent.click(
			screen.getByRole('button', {
				name: 'caseHandover.consent.info.more'
			})
		);
		const dialog = within(screen.getByRole('dialog'));
		expect(
			dialog.getByText('caseHandover.consent.info.takeover')
		).toBeTruthy();
		expect(
			dialog.queryByText('caseHandover.consent.info.OPT_IN')
		).toBeNull();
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
		confirmObjection();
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
			name: /caseHandover\.objectConfirm\.title/
		});
		expect(
			// Objecting does not undo a takeover that already happened, so the
			// dialog says exactly that (Codex on #2708), with the switch's own copy.
			within(dialog).getByText(
				'By turning on the switch, you consent to the temporary access and the data processing required for it. You may withdraw your consent at any time; active access then ends immediately. Your consultation continues either way.'
			)
		).toBeTruthy();
		expect(
			within(dialog).queryByText(/caseHandover\.alwaysAskConfirm/)
		).toBeNull();
		expect(onDecline).not.toHaveBeenCalled();
		expect(optOutSwitch.checked).toBe(true);

		fireEvent.click(
			within(dialog).getByRole('button', { name: 'app.cancel' })
		);
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
		expect(onDecline).not.toHaveBeenCalled();
		expect(optOutSwitch.checked).toBe(true);
	});

	it('switches the opt-out off only after "Ja, widersprechen"', () => {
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
		confirmObjection();

		expect(onDecline).toHaveBeenCalledOnce();
		expect(optOutSwitch.checked).toBe(false);
	});

	/* Product owner Frank, 2 Dec 2026: the opt-out message is a platform
	   notice (AGENTS.md "Notices in a chat"), so it is the round-info-icon
	   `ChatSystemMessageCard`, not the Carimat bubble. It keeps one switch;
	   the standing rule moved into the objection popup. */
	it('renders the opt-out message as a platform notice with only the request switch', () => {
		const { container } = render(
			<CaseHandoverConsentCard
				mode="OPT_OUT"
				onApprove={() => {}}
				onDecline={() => {}}
				futurePreference={<div data-testid="standing-rule" />}
			/>
		);
		const notice = screen.getByTestId('case-handover-inline-consent');
		expect(notice.getAttribute('data-cy')).toBe('chat-system-message');
		expect(
			within(notice).getByTestId('chat-system-message-avatar')
		).toBeTruthy();
		expect(container.querySelector('.carimatMessageFrame')).toBeNull();
		expect(
			within(notice).getByText('Privacy notice for case handover')
		).toBeTruthy();
		expect(screen.getAllByRole('switch')).toHaveLength(1);
		expect(screen.queryByTestId('standing-rule')).toBeNull();
		// "Mehr erfahren" keeps the existing information dialog.
		expect(
			within(notice).getByRole('button', {
				name: 'caseHandover.consent.info.more'
			})
		).toBeTruthy();
	});

	it('keeps the standing rule beside the buttons of an opt-in request', () => {
		render(
			<CaseHandoverConsentCard
				onApprove={() => {}}
				onDecline={() => {}}
				futurePreference={<div data-testid="standing-rule" />}
			/>
		);
		expect(screen.getByTestId('standing-rule')).toBeTruthy();
	});

	it('shows the case-handover icon on top of the objection popup', () => {
		render(
			<CaseHandoverConsentCard
				mode="OPT_OUT"
				onApprove={() => {}}
				onDecline={() => {}}
			/>
		);
		fireEvent.click(screen.getByRole('switch'));
		const dialog = screen.getByRole('dialog');
		expect(
			dialog.querySelector('.m3Dialog__heroIcon svg, .m3Dialog__heroIcon')
		).toBeTruthy();
		expect(
			dialog.querySelector('.m3Dialog__heroIcon')?.childElementCount
		).toBe(1);
	});

	it('offers "always ask" in the objection popup and saves it only when ticked and confirmed', () => {
		const onDecline = vi.fn();
		const onAlwaysAskInFuture = vi.fn();
		render(
			<CaseHandoverConsentCard
				mode="OPT_OUT"
				onApprove={() => {}}
				onDecline={onDecline}
				onAlwaysAskInFuture={onAlwaysAskInFuture}
			/>
		);
		const optOutSwitch = screen.getByRole('switch');

		// Ticked, then cancelled: nothing is saved, nothing declined.
		fireEvent.click(optOutSwitch);
		let option = within(screen.getByRole('dialog')).getByRole('checkbox', {
			name: 'caseHandover.objectConfirm.alwaysAskOption'
		}) as HTMLInputElement;
		expect(option.checked).toBe(false);
		fireEvent.click(option);
		expect(option.checked).toBe(true);
		fireEvent.click(
			within(screen.getByRole('dialog')).getByRole('button', {
				name: 'app.cancel'
			})
		);
		expect(onAlwaysAskInFuture).not.toHaveBeenCalled();
		expect(onDecline).not.toHaveBeenCalled();

		// Reopened: unticked again; confirmed without the tick saves no rule.
		fireEvent.click(optOutSwitch);
		option = within(screen.getByRole('dialog')).getByRole('checkbox', {
			name: 'caseHandover.objectConfirm.alwaysAskOption'
		}) as HTMLInputElement;
		expect(option.checked).toBe(false);
		confirmObjection();
		expect(onDecline).toHaveBeenCalledOnce();
		expect(onAlwaysAskInFuture).not.toHaveBeenCalled();
	});

	it('saves the "always ask" rule with the objection when ticked', () => {
		const onDecline = vi.fn();
		const onAlwaysAskInFuture = vi.fn();
		render(
			<CaseHandoverConsentCard
				mode="OPT_OUT"
				onApprove={() => {}}
				onDecline={onDecline}
				onAlwaysAskInFuture={onAlwaysAskInFuture}
			/>
		);
		fireEvent.click(screen.getByRole('switch'));
		fireEvent.click(
			within(screen.getByRole('dialog')).getByRole('checkbox', {
				name: 'caseHandover.objectConfirm.alwaysAskOption'
			})
		);
		confirmObjection();
		expect(onDecline).toHaveBeenCalledOnce();
		expect(onAlwaysAskInFuture).toHaveBeenCalledOnce();
	});

	it('offers no rule in the popup when there is none to save', () => {
		render(
			<CaseHandoverConsentCard
				mode="OPT_OUT"
				onApprove={() => {}}
				onDecline={() => {}}
			/>
		);
		fireEvent.click(screen.getByRole('switch'));
		expect(
			within(screen.getByRole('dialog')).queryByRole('checkbox')
		).toBeNull();
	});

	it('never declines a newer request with a confirmation opened for an older one (Codex on #2708)', async () => {
		const onDecline = vi.fn();
		const { rerender } = render(
			<CaseHandoverConsentCard
				mode="OPT_OUT"
				requestId="request-1"
				onApprove={() => {}}
				onDecline={onDecline}
			/>
		);
		fireEvent.click(screen.getByRole('switch'));
		expect(screen.getByRole('dialog')).toBeTruthy();

		// The same request re-rendered (new messages, polling): still asking.
		rerender(
			withUser(
				<CaseHandoverConsentCard
					mode="OPT_OUT"
					requestId="request-1"
					onApprove={() => {}}
					onDecline={onDecline}
				/>
			)
		);
		expect(screen.getByRole('dialog')).toBeTruthy();

		// A newer consent request becomes the active card meanwhile.
		rerender(
			withUser(
				<CaseHandoverConsentCard
					mode="OPT_OUT"
					requestId="request-2"
					onApprove={() => {}}
					onDecline={onDecline}
				/>
			)
		);

		// Confirming now would decline request-2: the dialog must be gone.
		expect(screen.queryByRole('dialog')).toBeNull();
		expect(onDecline).not.toHaveBeenCalled();
		expect((screen.getByRole('switch') as HTMLInputElement).checked).toBe(
			true
		);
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
		confirmObjection();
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
		confirmObjection();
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
