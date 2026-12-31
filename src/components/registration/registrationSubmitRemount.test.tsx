// @vitest-environment oriso-jsdom
import * as React from 'react';
import {
	act,
	cleanup,
	fireEvent,
	render,
	waitFor
} from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { Registration } from './Registration';
import {
	AppConfigContext,
	LocaleContext,
	NotificationsContext,
	RegistrationContext,
	TenantContext
} from '../../globalState';
import { GlobalComponentContext } from '../../globalState/provider/GlobalComponentContext';
import { UrlParamsContext } from '../../globalState/provider/UrlParamsProvider';
import { clearRegistrationSubmitting } from './registrationSubmission';
import { readAccountCreatedLogin } from './accountCreatedLogin';
import { appSnackbarStack } from '../m3Snackbar/snackbarStack';

/**
 * The registration request, controlled by each test. It stays in flight until a
 * test settles it, which is the state under test. Hoisted with the `vi.mock`
 * calls below, which run before this file's own imports are evaluated.
 */
const {
	accountExists,
	pendingRegistration,
	redirectToApp,
	redirectToLogin,
	settle
} = vi.hoisted(() => {
	const settle: {
		resolve?: () => void;
		reject?: (error: unknown) => void;
	} = {};
	return {
		settle,
		accountExists: vi.fn(async (..._args: unknown[]) => false),
		redirectToApp: vi.fn(),
		redirectToLogin: vi.fn(),
		pendingRegistration: vi.fn(
			(..._args: unknown[]) =>
				new Promise<void>((resolve, reject) => {
					settle.resolve = resolve;
					settle.reject = reject;
				})
		)
	};
});

const { patchUserData } = vi.hoisted(() => ({
	patchUserData: vi.fn(async (..._args: unknown[]) => undefined)
}));

vi.mock('../../api/apiPatchUserData', () => ({
	apiPatchUserData: (...args: unknown[]) => patchUserData(...args)
}));

/** Lottie touches a canvas 2d context at module load; jsdom has none. */
vi.mock('lottie-react', () => ({ default: () => null }));

vi.mock('../../components/stageLayout/StageLayout', () => ({
	StageLayout: ({
		children,
		showLoginLink
	}: {
		children: React.ReactNode;
		showLoginLink?: boolean;
	}) => (
		<div data-testid="stage-layout" data-show-login={String(showLoginLink)}>
			{children}
		</div>
	)
}));

/* The real ones leave the document, which a test cannot come back from — and
   each is the end of its path, so it is what the test waits for. */
vi.mock('./autoLogin', async (importOriginal) => {
	const actual = await importOriginal<Record<string, unknown>>();
	return { ...actual, redirectToApp, redirectToLogin };
});

vi.mock('../../api', async (importOriginal) => {
	const actual = await importOriginal<Record<string, unknown>>();
	return {
		...actual,
		apiPostRegistration: (...args: unknown[]) =>
			pendingRegistration(...args),
		accountExistsAfterTimeout: (...args: unknown[]) =>
			accountExists(...args),
		apiGetAskerSessionList: vi.fn(async () => ({ sessions: [] }))
	};
});

/**
 * # What this file is for
 *
 * A person presses "Registrieren", the handover screen comes up — and then the
 * account form is back on screen, their own password in the field, before the
 * app finally jumps away and loads again (Frank, 2026-09-22: "Ich sehe auf
 * einmal kurz wieder mein Passwort. Dann springt es weg. Und lädt wieder.").
 *
 * The cause is a remount, not a navigation: applying the authentication cookie
 * reloads the tenant, and the provider above the router renders nothing while
 * it does (ORISO-Frontend#1475). Everything below unmounts and mounts again
 * mid-submit. What this test does is exactly that — unmount the registration
 * screen while the registration request is still in flight and mount it again —
 * and it holds the screen to the only honest answer: the account has been
 * submitted, so the handover stands and the form does not come back.
 *
 * The step body is stubbed. This is about what the screen shows while a submit
 * is in flight, not about the account form, which has its own tests.
 */
const Step = () => <div data-testid="step-body" />;

const availableSteps = [
	{
		name: 'topic-selection',
		component: Step,
		mandatoryFields: ['mainTopic']
	},
	{
		name: 'account-data',
		component: Step,
		mandatoryFields: ['username', 'password']
	}
];

const registrationData = {
	mainTopicId: '1',
	mainTopic: { id: 1, name: 'Thema' },
	agencyId: '7',
	agency: { id: 7, name: 'Beratungsstelle' },
	zipcode: '50667',
	username: 'blaue-wolke',
	password: 'Sicher!Genug-2026'
};

const renderAccountStep = (
	urlParams?: Record<string, unknown>,
	data: Record<string, unknown> = registrationData,
	addNotification: (notification: unknown) => void = () => undefined
) => {
	const screen = (
		<AppConfigContext.Provider value={{} as any}>
			<GlobalComponentContext.Provider
				value={{ Stage: () => <div /> } as any}
			>
				<NotificationsContext.Provider
					value={{ addNotification } as any}
				>
					<TenantContext.Provider value={{ tenant: null } as any}>
						<LocaleContext.Provider value={{ locale: 'de' } as any}>
							<RegistrationContext.Provider
								value={
									{
										disabledNextButton: false,
										setDisabledNextButton: () => undefined,
										updateRegistrationData: () => undefined,
										registrationData: data,
										availableSteps,
										registrationConsultingType: null
									} as any
								}
							>
								<MemoryRouter
									initialEntries={[
										'/registration/account-data'
									]}
								>
									<Routes>
										<Route
											path="/registration/:step"
											element={<Registration />}
										/>
									</Routes>
								</MemoryRouter>
							</RegistrationContext.Provider>
						</LocaleContext.Provider>
					</TenantContext.Provider>
				</NotificationsContext.Provider>
			</GlobalComponentContext.Provider>
		</AppConfigContext.Provider>
	);
	return render(
		urlParams ? (
			<UrlParamsContext.Provider value={urlParams as any}>
				{screen}
			</UrlParamsContext.Provider>
		) : (
			screen
		)
	);
};

const registerButton = () =>
	document.querySelector('[data-cy="button-register"]') as HTMLElement;
const handover = () =>
	document.querySelector('[data-cy="registration-handover"]');
const form = () => document.querySelector('[data-cy="registration-form"]');

beforeEach(() => {
	clearRegistrationSubmitting();
	pendingRegistration.mockClear();
	patchUserData.mockClear();
	accountExists.mockClear();
	redirectToApp.mockClear();
	redirectToLogin.mockClear();
	settle.reject = undefined;
	settle.resolve = undefined;
});

afterEach(() => {
	cleanup();
	clearRegistrationSubmitting();
	sessionStorage.clear();
});

describe('registration — a submit that is already in flight', () => {
	it('keeps the handover screen when the surface is mounted again mid-submit', async () => {
		const first = renderAccountStep();

		fireEvent.click(registerButton());

		await waitFor(() => expect(handover()).toBeTruthy());
		expect(form(), 'the account form gave way to the handover').toBeNull();
		expect(pendingRegistration).toHaveBeenCalledTimes(1);

		// The tenant refresh: everything below the provider goes away and comes
		// back while the request is still open.
		first.unmount();
		renderAccountStep();

		await waitFor(() => expect(handover()).toBeTruthy());
		expect(
			form(),
			'the account form must not return once the account was submitted'
		).toBeNull();
		expect(
			pendingRegistration,
			'and the account must not be registered a second time'
		).toHaveBeenCalledTimes(1);
	});

	it('gives the form back when the submit fails after the remount', async () => {
		/* The `catch` runs in the closure of the screen that is already gone.
		   If the new screen had only sampled the flag at mount, it would sit on
		   the handover for ever with no way back (CodeRabbit on #1514). */
		const first = renderAccountStep();

		fireEvent.click(registerButton());
		await waitFor(() => expect(handover()).toBeTruthy());

		first.unmount();
		renderAccountStep();
		await waitFor(() => expect(handover()).toBeTruthy());

		await act(async () => {
			settle.reject?.(new Error('username already taken'));
			await Promise.resolve();
		});

		await waitFor(() => expect(form()).toBeTruthy());
		expect(
			handover(),
			'the handover gives way once the submit has failed'
		).toBeNull();
		expect(
			redirectToLogin,
			'no account was created — there is nothing to log in to'
		).not.toHaveBeenCalled();
		expect(readAccountCreatedLogin()).toBeNull();
	});

	it('keeps the handover when the account exists and only the tidy-up fails', async () => {
		/* Web Storage throws when it is disabled or full. That happens *after*
		   the account was created, so reporting it as a failed registration
		   would put the form back and invite a second account for someone who
		   already has one (CodeRabbit on #1514). */
		const setItem = vi
			.spyOn(Storage.prototype, 'setItem')
			.mockImplementation(() => {
				throw new Error('storage is disabled');
			});

		try {
			renderAccountStep();
			fireEvent.click(registerButton());
			await waitFor(() => expect(handover()).toBeTruthy());

			await act(async () => {
				settle.resolve?.();
				await Promise.resolve();
				await Promise.resolve();
			});

			/* The successful path ends in the redirect, so waiting for it is
			   what says the tidy-up and the session lookup are done — a fixed
			   delay would only say that some time has passed
			   (CodeRabbit on #1514). */
			await waitFor(() => expect(redirectToApp).toHaveBeenCalled());

			expect(
				form(),
				'the account exists — the form must not come back'
			).toBeNull();
			expect(handover()).toBeTruthy();
		} finally {
			setItem.mockRestore();
		}
	});

	it('sends the person to the login when the account exists and the auto-login fails', async () => {
		/* `apiPostRegistration` posts the registration *and then* logs in, and
		   resolves only when both have worked. An auto-login that fails after
		   the account was created would otherwise arrive in the same `catch`
		   as a registration that never happened — form back, second account
		   offered to someone who already has one (CodeRabbit on #1514).

		   Keeping the handover up is not the answer on its own either: nothing
		   ends it, so "Fast geschafft." would stand for good, with no message
		   and no way on. The account exists; logging in is the one step left
		   that can still work, so that is where the person goes. */
		renderAccountStep();
		fireEvent.click(registerButton());
		await waitFor(() => expect(handover()).toBeTruthy());

		const onAccountCreated = pendingRegistration.mock.calls[0]?.[4];
		expect(
			typeof onAccountCreated,
			'the screen has to be told the account exists before the auto-login can fail'
		).toBe('function');

		await act(async () => {
			(onAccountCreated as () => void)();
			settle.reject?.(new Error('auto-login failed'));
			await Promise.resolve();
			await Promise.resolve();
		});

		expect(
			form(),
			'the account exists — the form must not come back'
		).toBeNull();
		expect(
			redirectToLogin,
			'the handover must end somewhere — the login is where the account can still be used'
		).toHaveBeenCalledTimes(1);
		expect(redirectToApp).not.toHaveBeenCalled();
		expect(
			readAccountCreatedLogin(),
			'the login page has to know why the person is there, and which User-ID they chose (#1533)'
		).toEqual({ username: 'blaue-wolke' });
	});

	it('sends the person to the login when the sign-up timed out but the account exists', async () => {
		/* A centre with many counsellors makes sign-up slower than the browser
		   waits, and the server still creates the account after the browser
		   gave up (Dev, 9 Oct 2026: 52 s). The form would come back with
		   "User-ID already taken" for a person who already has an account. */
		accountExists.mockResolvedValueOnce(true);
		renderAccountStep();
		fireEvent.click(registerButton());
		await waitFor(() => expect(handover()).toBeTruthy());

		await act(async () => {
			settle.reject?.(new Error('TIMEOUT'));
			await Promise.resolve();
			await Promise.resolve();
		});

		await waitFor(() => expect(redirectToLogin).toHaveBeenCalledTimes(1));
		expect(accountExists).toHaveBeenCalledWith(
			expect.objectContaining({ message: 'TIMEOUT' }),
			'blaue-wolke'
		);
		expect(
			form(),
			'the account exists — the form must not come back'
		).toBeNull();
		expect(readAccountCreatedLogin()).toEqual({ username: 'blaue-wolke' });
	});

	it('shows the form on a fresh visit, because no submit is in flight', async () => {
		renderAccountStep();

		await waitFor(() => expect(form()).toBeTruthy());
		expect(handover()).toBeNull();
	});
});

describe('registration — the centre is refused for its legal texts (#3068)', () => {
	const refusal = () =>
		new Response('', {
			status: 403,
			headers: { 'X-Reason': 'CENTRE_LEGAL_TEXTS_MISSING' }
		});
	const popUp = () => document.querySelector('[role="alert"]');
	const submitAndRefuse = async () => {
		fireEvent.click(registerButton());
		await waitFor(() => expect(handover()).toBeTruthy());
		await act(async () => {
			settle.reject?.(refusal());
			await Promise.resolve();
		});
		await waitFor(() => expect(form()).toBeTruthy());
	};

	afterEach(() => appSnackbarStack.clear());

	it('says so in the error pop-up, each time, and never in the old toast', async () => {
		const addNotification = vi.fn();
		renderAccountStep(undefined, registrationData, addNotification);

		await submitAndRefuse();
		await waitFor(() =>
			expect(popUp()?.textContent).toContain(
				'counselling.legalTexts.blocked.title'
			)
		);

		fireEvent.click(popUp()?.querySelector('button') as HTMLElement);
		await waitFor(() => expect(popUp()).toBeNull());

		await submitAndRefuse();
		await waitFor(() => expect(popUp()).toBeTruthy());
		expect(addNotification).not.toHaveBeenCalled();
	});

	it('says so on the screen that was mounted again mid-submit', async () => {
		const first = renderAccountStep();
		fireEvent.click(registerButton());
		await waitFor(() => expect(handover()).toBeTruthy());
		first.unmount();
		renderAccountStep();

		await act(async () => {
			settle.reject?.(refusal());
			await Promise.resolve();
		});

		await waitFor(() => expect(popUp()).toBeTruthy());
	});
});

describe('registration — the preselected topic while the account is created', () => {
	const preselected = () => document.querySelector('[data-cy="preselected"]');

	it('is shown with the form and gone once the handover takes over', async () => {
		renderAccountStep({ topic: { id: 1, name: 'Schulden' } });
		expect(preselected(), 'shown while the person fills the form').not.toBe(
			null
		);

		fireEvent.click(registerButton());
		await waitFor(() => expect(handover()).toBeTruthy());

		expect(
			preselected(),
			'the handover is not interrupted by the topic box'
		).toBeNull();
	});
});

describe('registration — the login button while the account is created', () => {
	const stageLayouts = () =>
		Array.from(document.querySelectorAll('[data-testid="stage-layout"]'));

	/* The handover brings its own frame, so the form's page is replaced, not
	   left standing with the button sliding out (Codex on #1766). */
	it('stays with the form and goes with the page when the handover takes over', async () => {
		renderAccountStep();
		await waitFor(() => expect(form()).toBeTruthy());
		expect(
			stageLayouts().map((l) => l.getAttribute('data-show-login'))
		).toEqual(['true']);

		fireEvent.click(registerButton());
		await waitFor(() => expect(handover()).toBeTruthy());

		const layouts = stageLayouts();
		expect(layouts, 'one page: the handover’s').toHaveLength(1);
		expect(layouts[0].contains(handover())).toBe(true);
		expect(layouts[0].contains(form()), 'the form’s page is gone').toBe(
			false
		);
	});
});

describe('registration — no display name is sent (#2210)', () => {
	it('drops a display name restored from an older registration draft', async () => {
		/* An interrupted sign-up saved by the version that still had the field
		   comes back from sessionStorage with `displayName` in it. It must not
		   reach the server: nothing on screen shows it any more, and it may be
		   a password typed into the wrong field (#2073). */
		renderAccountStep(undefined, {
			...registrationData,
			displayName: 'Sicher!Genug-2026'
		});

		fireEvent.click(registerButton());
		await waitFor(() => expect(pendingRegistration).toHaveBeenCalled());

		const [, sent] = pendingRegistration.mock.calls[0] as [
			unknown,
			Record<string, unknown>
		];
		expect(sent).not.toHaveProperty('displayName');
		expect(sent.username).toBe('blaue-wolke');
	});
});

describe('registration — the picture of the admin-chosen set (ORISO-Admin#1527)', () => {
	it('stores a shape on the new account before the app opens, never in the registration request', async () => {
		renderAccountStep(undefined, {
			...registrationData,
			avatarId: 'geometry-circle-2'
		});
		fireEvent.click(registerButton());
		await waitFor(() => expect(pendingRegistration).toHaveBeenCalled());
		expect(pendingRegistration.mock.calls[0][1]).not.toHaveProperty(
			'avatarId'
		);
		await act(async () => settle.resolve?.());
		await waitFor(() => expect(redirectToApp).toHaveBeenCalled());
		expect(patchUserData).toHaveBeenCalledWith({
			avatarId: 'geometry-circle-2'
		});
	});

	it('stores nothing for an animal, which the User-ID already names', async () => {
		renderAccountStep();
		fireEvent.click(registerButton());
		await waitFor(() => expect(pendingRegistration).toHaveBeenCalled());
		await act(async () => settle.resolve?.());
		await waitFor(() => expect(redirectToApp).toHaveBeenCalled());
		expect(patchUserData).not.toHaveBeenCalled();
	});
});
