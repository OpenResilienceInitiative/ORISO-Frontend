// @vitest-environment oriso-jsdom

import * as React from 'react';
import {
	act,
	cleanup,
	render,
	screen,
	fireEvent,
	waitFor
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import {
	setValueInCookie,
	deleteCookieByName
} from '../sessionCookie/accessSessionCookie';
import { ModalContext } from '../../globalState/context/ModalContext';
import type { OVERLAY_TYPES } from '../../globalState/interfaces/AppConfig/OverlaysConfigInterface';
import { TwoFactorSetupDialog } from './TwoFactorSetupDialog';
import { TWO_FACTOR_TYPES, type TwoFactorType } from './twoFactorAuthConstants';

const emailPermission = vi.hoisted(() => ({ allowed: true }));
vi.mock('../../hooks/useAccountEmailCollectionAllowed', () => ({
	useAccountEmailCollectionAllowed: () => emailPermission.allowed
}));

type MuiMockProps = React.PropsWithChildren<{
	'aria-describedby'?: string;
	'autoFocus'?: boolean;
	'className'?: string;
	'disabled'?: boolean;
	'href'?: string;
	'id'?: string;
	'label'?: string;
	'onChange'?: React.ChangeEventHandler<HTMLInputElement>;
	'onClick'?: () => void;
	'open'?: boolean;
	'rel'?: string;
	'role'?: string;
	'startIcon'?: React.ReactNode;
	'target'?: string;
	'type'?: string;
	'value'?: string;
	'aria-label'?: string;
}>;

const apiPutTwoFactorAuthAppMock = vi.fn();
const apiPutTwoFactorAuthEmailMock = vi.fn();
const apiPostTwoFactorAuthEmailWithCodeMock = vi.fn();
const apiPatchTwoFactorAuthEncourageMock = vi.fn();

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, options?: Record<string, string>) =>
			options?.email ? `${key}:${options.email}` : key
	})
}));

vi.mock('../../api', () => ({
	apiPatchTwoFactorAuthEncourage: (...args: unknown[]) =>
		apiPatchTwoFactorAuthEncourageMock(...args),
	apiPostTwoFactorAuthEmailWithCode: (...args: unknown[]) =>
		apiPostTwoFactorAuthEmailWithCodeMock(...args),
	apiPutTwoFactorAuthApp: (...args: unknown[]) =>
		apiPutTwoFactorAuthAppMock(...args),
	apiPutTwoFactorAuthEmail: (...args: unknown[]) =>
		apiPutTwoFactorAuthEmailMock(...args),
	FETCH_ERRORS: {
		BAD_REQUEST: 'BAD_REQUEST',
		CONFLICT: 'CONFLICT',
		PRECONDITION_FAILED: 'PRECONDITION_FAILED',
		SECOND_FACTOR_ALREADY_ACTIVE: 'SECOND_FACTOR_ALREADY_ACTIVE',
		TOO_MANY_REQUESTS: 'TOO_MANY_REQUESTS'
	}
}));

vi.mock('./twoFactorSetupDialog.styles.scss', () => ({}));

// The password-and-code step has its own tests; here only who asks for it.
vi.mock('./TwoFactorRemoveDialog', () => ({
	TwoFactorRemoveDialog: ({
		type,
		onRemoved,
		onCancel
	}: {
		type?: string;
		onRemoved: () => void;
		onCancel: () => void;
	}) => (
		<div data-testid="remove-factor" data-type={type}>
			<button type="button" onClick={onRemoved}>
				confirmed with password and code
			</button>
			<button type="button" onClick={onCancel}>
				cancel removal
			</button>
		</div>
	)
}));

vi.mock('@mui/material', async () => {
	const ReactModule = await import('react');

	return {
		Box: ({ children, className, id }: MuiMockProps) =>
			ReactModule.createElement('div', { className, id }, children),
		Button: ({
			'aria-describedby': ariaDescribedBy,
			children,
			className,
			disabled,
			onClick,
			startIcon
		}: MuiMockProps) =>
			ReactModule.createElement(
				'button',
				{
					'aria-describedby': ariaDescribedBy,
					className,
					disabled,
					onClick,
					'type': 'button'
				},
				startIcon,
				children
			),
		Dialog: ({
			'aria-describedby': ariaDescribedBy,
			children,
			className,
			open
		}: MuiMockProps) =>
			open
				? ReactModule.createElement(
						'div',
						{
							'aria-describedby': ariaDescribedBy,
							className,
							'role': 'dialog'
						},
						children
					)
				: null,
		Fade: ({ children }: MuiMockProps) =>
			ReactModule.createElement(ReactModule.Fragment, null, children),
		IconButton: ({
			children,
			className,
			disabled,
			onClick,
			'aria-label': ariaLabel
		}: MuiMockProps) =>
			ReactModule.createElement(
				'button',
				{
					'aria-label': ariaLabel,
					className,
					disabled,
					onClick,
					'type': 'button'
				},
				children
			),
		Link: ({ children, href, rel, target }: MuiMockProps) =>
			ReactModule.createElement('a', { href, rel, target }, children),
		TextField: ({
			autoFocus,
			disabled,
			label,
			onChange,
			type = 'text',
			value
		}: MuiMockProps) =>
			ReactModule.createElement(
				'label',
				null,
				label,
				ReactModule.createElement('input', {
					'aria-label': label,
					autoFocus,
					disabled,
					onChange,
					type,
					value
				})
			),
		Tooltip: ({ children }: MuiMockProps) =>
			ReactModule.createElement(ReactModule.Fragment, null, children),
		Typography: ({ children, className, id, role }: MuiMockProps) =>
			ReactModule.createElement('div', { className, id, role }, children)
	};
});

vi.mock('../../resources/img/icons/two-factor/decision_400.svg', () => ({
	ReactComponent: (props: React.SVGProps<SVGSVGElement>) => (
		<svg aria-hidden="true" {...props} />
	)
}));
vi.mock('../../resources/img/icons/two-factor/decision_filled.svg', () => ({
	ReactComponent: (props: React.SVGProps<SVGSVGElement>) => (
		<svg aria-hidden="true" {...props} />
	)
}));
vi.mock('../../resources/img/icons/two-factor/install_400.svg', () => ({
	ReactComponent: (props: React.SVGProps<SVGSVGElement>) => (
		<svg aria-hidden="true" {...props} />
	)
}));
vi.mock('../../resources/img/icons/two-factor/install_filled.svg', () => ({
	ReactComponent: (props: React.SVGProps<SVGSVGElement>) => (
		<svg aria-hidden="true" {...props} />
	)
}));
vi.mock('../../resources/img/icons/two-factor/select_account_400.svg', () => ({
	ReactComponent: (props: React.SVGProps<SVGSVGElement>) => (
		<svg aria-hidden="true" {...props} />
	)
}));
vi.mock(
	'../../resources/img/icons/two-factor/select_account_filled.svg',
	() => ({
		ReactComponent: (props: React.SVGProps<SVGSVGElement>) => (
			<svg aria-hidden="true" {...props} />
		)
	})
);
vi.mock('../../resources/img/icons/two-factor/connect_400.svg', () => ({
	ReactComponent: (props: React.SVGProps<SVGSVGElement>) => (
		<svg aria-hidden="true" {...props} />
	)
}));
vi.mock('../../resources/img/icons/two-factor/connect_filled.svg', () => ({
	ReactComponent: (props: React.SVGProps<SVGSVGElement>) => (
		<svg aria-hidden="true" {...props} />
	)
}));
vi.mock('../../resources/img/icons/two-factor/verification_400.svg', () => ({
	ReactComponent: (props: React.SVGProps<SVGSVGElement>) => (
		<svg aria-hidden="true" {...props} />
	)
}));
vi.mock('../../resources/img/icons/two-factor/verification_filled.svg', () => ({
	ReactComponent: (props: React.SVGProps<SVGSVGElement>) => (
		<svg aria-hidden="true" {...props} />
	)
}));
vi.mock('../../resources/img/icons/two-factor/confirm_400.svg', () => ({
	ReactComponent: (props: React.SVGProps<SVGSVGElement>) => (
		<svg aria-hidden="true" {...props} />
	)
}));
vi.mock('../../resources/img/icons/two-factor/confirm_filled.svg', () => ({
	ReactComponent: (props: React.SVGProps<SVGSVGElement>) => (
		<svg aria-hidden="true" {...props} />
	)
}));
vi.mock('../animatedIllustration/AnimatedIllustration', () => ({
	CheckAnimation: (props: React.SVGProps<SVGSVGElement>) => (
		<svg data-testid="success-checkmark" {...props} />
	)
}));

const clickButton = (name: string) => {
	fireEvent.click(screen.getByRole('button', { name }));
};

const renderDialog = (
	overrideProps: Partial<
		React.ComponentProps<typeof TwoFactorSetupDialog>
	> = {}
) => {
	const onClose = vi.fn();
	const onDisable = vi.fn();
	const onSetupAborted = vi.fn();
	const onSetupComplete = vi.fn();

	const DialogHarness = () => {
		const [overlays, setOverlays] = React.useState<
			{ id: string; name: OVERLAY_TYPES }[]
		>([]);
		const addOverlay = React.useCallback(
			(overlay: { id: string; name: OVERLAY_TYPES }) =>
				setOverlays([overlay]),
			[]
		);
		const removeOverlay = React.useCallback(
			(id: string) =>
				setOverlays((current) =>
					current.filter((overlay) => overlay.id !== id)
				),
			[]
		);

		return (
			<ModalContext.Provider
				value={{
					overlays,
					setOverlays,
					addOverlay,
					removeOverlay
				}}
			>
				<TwoFactorSetupDialog
					canClose
					canDisable={false}
					currentType={TWO_FACTOR_TYPES.NONE}
					email="maxmuster@email.de"
					onClose={onClose}
					onDisable={onDisable}
					onSetupAborted={onSetupAborted}
					onSetupComplete={onSetupComplete}
					open
					qrCode="iVBORw0KGgo="
					secret="12345678901234567890123456789012"
					{...overrideProps}
				/>
			</ModalContext.Provider>
		);
	};

	const view = render(
		<>
			<div className="app" />
			<DialogHarness />
		</>
	);

	return {
		onClose,
		onDisable,
		onSetupAborted,
		onSetupComplete,
		refresh: (next: typeof overrideProps = {}) => {
			overrideProps = { ...overrideProps, ...next };
			view.rerender(
				<>
					<div className="app" />
					<DialogHarness />
				</>
			);
		}
	};
};

describe('TwoFactorSetupDialog', () => {
	afterEach(() => {
		vi.clearAllMocks();
		emailPermission.allowed = true;
		document.body.innerHTML = '';
	});

	it('opens the decision dialog and supports back and close navigation', async () => {
		const { onClose } = renderDialog();

		expect(
			await screen.findByText('twoFactorAuth.setupDialog.decision.title')
		).toBeTruthy();
		clickButton('twoFactorAuth.setupDialog.decision.app');

		expect(
			await screen.findByText(
				'twoFactorAuth.setupDialog.app.install.copy'
			)
		).toBeTruthy();
		clickButton('twoFactorAuth.setupDialog.action.back');

		expect(
			await screen.findByText('twoFactorAuth.setupDialog.decision.copy')
		).toBeTruthy();
		fireEvent.click(
			screen.getAllByRole('button', {
				name: 'twoFactorAuth.setupDialog.action.close'
			})[1]
		);

		expect(onClose).toHaveBeenCalledTimes(1);
	});

	// FE#2440: accounts without an e-mail (converted live-chat guests) get
	// `email: null` from /users/data; with e-mail collection off the dialog
	// threw on `null.trim()` and took the whole settings page down.
	it('renders for an account without e-mail when e-mail collection is off', async () => {
		emailPermission.allowed = false;
		renderDialog({ email: null });

		expect(
			await screen.findByText('twoFactorAuth.setupDialog.decision.title')
		).toBeTruthy();
	});

	it('does not render a close action when setup is forced', async () => {
		renderDialog({ canClose: false });

		expect(
			await screen.findByText('twoFactorAuth.setupDialog.decision.title')
		).toBeTruthy();
		expect(
			screen.queryByRole('button', {
				name: 'twoFactorAuth.setupDialog.action.close'
			})
		).toBeNull();
	});

	it('completes the authenticator app setup path', async () => {
		apiPutTwoFactorAuthAppMock.mockResolvedValue(undefined);
		apiPatchTwoFactorAuthEncourageMock.mockResolvedValue(undefined);
		const { onSetupComplete } = renderDialog();

		await screen.findByText('twoFactorAuth.setupDialog.decision.app');
		clickButton('twoFactorAuth.setupDialog.decision.app');
		clickButton('twoFactorAuth.setupDialog.app.install.done');
		clickButton('twoFactorAuth.setupDialog.action.next');
		fireEvent.change(
			await screen.findByLabelText(
				'twoFactorAuth.setupDialog.app.verify.input'
			),
			{ target: { value: '123456' } }
		);
		clickButton('twoFactorAuth.setupDialog.action.confirm');

		await waitFor(() =>
			expect(apiPutTwoFactorAuthAppMock).toHaveBeenCalledWith({
				otp: '123456',
				secret: '12345678901234567890123456789012'
			})
		);
		expect(apiPatchTwoFactorAuthEncourageMock).toHaveBeenCalledWith(false);
		expect(onSetupComplete).toHaveBeenCalledTimes(1);
		expect(
			await screen.findByText(
				'twoFactorAuth.setupDialog.app.success.title'
			)
		).toBeTruthy();

		// Success plays the shared confirmation animation, and its lone close
		// action switches the footer to the single-column row.
		expect(screen.getByTestId('success-checkmark')).toBeTruthy();
		const actions = document.querySelector(
			'.twoFactorSetupDialog__actions'
		);
		expect(
			actions?.classList.contains('twoFactorSetupDialog__actions--single')
		).toBe(true);
		expect(actions?.querySelectorAll('button')).toHaveLength(1);
	});

	it('keeps the success step when refreshed user data changes the current type', async () => {
		apiPutTwoFactorAuthAppMock.mockResolvedValue(undefined);
		apiPatchTwoFactorAuthEncourageMock.mockResolvedValue(undefined);

		const DialogHarness = () => {
			const [currentType, setCurrentType] = React.useState<TwoFactorType>(
				TWO_FACTOR_TYPES.NONE
			);
			const [overlays, setOverlays] = React.useState<
				{ id: string; name: OVERLAY_TYPES }[]
			>([]);
			const addOverlay = React.useCallback(
				(overlay: { id: string; name: OVERLAY_TYPES }) =>
					setOverlays([overlay]),
				[]
			);
			const removeOverlay = React.useCallback(
				(id: string) =>
					setOverlays((current) =>
						current.filter((overlay) => overlay.id !== id)
					),
				[]
			);

			return (
				<ModalContext.Provider
					value={{
						overlays,
						setOverlays,
						addOverlay,
						removeOverlay
					}}
				>
					<TwoFactorSetupDialog
						canClose
						canDisable={false}
						currentType={currentType}
						email="maxmuster@email.de"
						onClose={vi.fn()}
						onDisable={vi.fn()}
						onSetupComplete={() =>
							setCurrentType(TWO_FACTOR_TYPES.APP)
						}
						open
						qrCode="iVBORw0KGgo="
						secret="12345678901234567890123456789012"
					/>
				</ModalContext.Provider>
			);
		};

		render(
			<>
				<div className="app" />
				<DialogHarness />
			</>
		);

		await screen.findByText('twoFactorAuth.setupDialog.decision.app');
		clickButton('twoFactorAuth.setupDialog.decision.app');
		clickButton('twoFactorAuth.setupDialog.app.install.done');
		clickButton('twoFactorAuth.setupDialog.action.next');
		fireEvent.change(
			await screen.findByLabelText(
				'twoFactorAuth.setupDialog.app.verify.input'
			),
			{ target: { value: '123456' } }
		);
		clickButton('twoFactorAuth.setupDialog.action.confirm');

		expect(
			await screen.findByText(
				'twoFactorAuth.setupDialog.app.success.title'
			)
		).toBeTruthy();
		expect(
			screen.queryByText('twoFactorAuth.setupDialog.decision.copy')
		).toBeNull();
	});

	it('sends, resends, and validates the email setup code', async () => {
		apiPutTwoFactorAuthEmailMock.mockResolvedValue(undefined);
		apiPostTwoFactorAuthEmailWithCodeMock.mockResolvedValue(undefined);
		apiPatchTwoFactorAuthEncourageMock.mockResolvedValue(undefined);
		const { onSetupComplete } = renderDialog();

		await screen.findByText('twoFactorAuth.setupDialog.decision.email');
		clickButton('twoFactorAuth.setupDialog.decision.email');
		clickButton('twoFactorAuth.setupDialog.action.next');

		await waitFor(() =>
			expect(apiPutTwoFactorAuthEmailMock).toHaveBeenCalledWith(
				'maxmuster@email.de'
			)
		);
		// The connect step only renders after apiPutTwoFactorAuthEmail resolves
		// and its state updates flush — on loaded CI runners that can exceed the
		// 1s default findBy timeout, so anchor the step change generously first.
		await screen.findByLabelText(
			'twoFactorAuth.setupDialog.email.connect.input',
			{},
			{ timeout: 10000 }
		);
		fireEvent.click(
			await screen.findByRole('button', {
				name: 'twoFactorAuth.setupDialog.email.connect.resend'
			})
		);
		await waitFor(() =>
			expect(apiPutTwoFactorAuthEmailMock).toHaveBeenCalledTimes(2)
		);

		fireEvent.change(
			await screen.findByLabelText(
				'twoFactorAuth.setupDialog.email.connect.input'
			),
			{ target: { value: '654321' } }
		);
		clickButton('twoFactorAuth.setupDialog.action.confirm');

		await waitFor(() =>
			expect(apiPostTwoFactorAuthEmailWithCodeMock).toHaveBeenCalledWith(
				'654321'
			)
		);
		expect(onSetupComplete).toHaveBeenCalledTimes(1);
		expect(
			await screen.findByText(
				'twoFactorAuth.setupDialog.email.success.title'
			)
		).toBeTruthy();
	});

	it('shows email success when refreshed user data is still stale', async () => {
		apiPutTwoFactorAuthEmailMock.mockResolvedValue(undefined);
		apiPostTwoFactorAuthEmailWithCodeMock.mockResolvedValue(undefined);
		apiPatchTwoFactorAuthEncourageMock.mockResolvedValue(undefined);
		const { onSetupAborted, onSetupComplete } = renderDialog();
		onSetupComplete.mockRejectedValue(new Error('STALE_USER_DATA'));

		await screen.findByText('twoFactorAuth.setupDialog.decision.email');
		clickButton('twoFactorAuth.setupDialog.decision.email');
		clickButton('twoFactorAuth.setupDialog.action.next');
		await screen.findByLabelText(
			'twoFactorAuth.setupDialog.email.connect.input'
		);
		fireEvent.change(
			screen.getByLabelText(
				'twoFactorAuth.setupDialog.email.connect.input'
			),
			{ target: { value: '614805' } }
		);
		clickButton('twoFactorAuth.setupDialog.action.confirm');

		expect(
			await screen.findByText(
				'twoFactorAuth.setupDialog.email.success.title'
			)
		).toBeTruthy();
		expect(onSetupAborted).toHaveBeenCalledTimes(1);
		expect(
			screen.queryByText('twoFactorAuth.setupDialog.error.emailSetup')
		).toBeNull();
	});

	it('shows success when post-activation encourage fails', async () => {
		apiPutTwoFactorAuthAppMock.mockResolvedValue(undefined);
		apiPatchTwoFactorAuthEncourageMock.mockRejectedValue(
			new Error('ENCOURAGE_FAILED')
		);
		const { onSetupComplete } = renderDialog();

		await screen.findByText('twoFactorAuth.setupDialog.decision.app');
		clickButton('twoFactorAuth.setupDialog.decision.app');
		clickButton('twoFactorAuth.setupDialog.app.install.done');
		clickButton('twoFactorAuth.setupDialog.action.next');
		fireEvent.change(
			await screen.findByLabelText(
				'twoFactorAuth.setupDialog.app.verify.input'
			),
			{ target: { value: '123456' } }
		);
		clickButton('twoFactorAuth.setupDialog.action.confirm');

		await waitFor(() => expect(onSetupComplete).toHaveBeenCalledTimes(1));
		expect(
			await screen.findByText(
				'twoFactorAuth.setupDialog.app.success.title'
			)
		).toBeTruthy();
		expect(
			screen.queryByText('twoFactorAuth.setupDialog.error.appSetup')
		).toBeNull();
	});

	it('shows app success when user data refresh fails after activation', async () => {
		apiPutTwoFactorAuthAppMock.mockResolvedValue(undefined);
		apiPatchTwoFactorAuthEncourageMock.mockResolvedValue(undefined);
		const onSetupComplete = vi
			.fn()
			.mockRejectedValue(new Error('SYNC_FAILED'));
		const { onSetupAborted } = renderDialog({ onSetupComplete });

		await screen.findByText('twoFactorAuth.setupDialog.decision.app');
		clickButton('twoFactorAuth.setupDialog.decision.app');
		clickButton('twoFactorAuth.setupDialog.app.install.done');
		clickButton('twoFactorAuth.setupDialog.action.next');
		fireEvent.change(
			await screen.findByLabelText(
				'twoFactorAuth.setupDialog.app.verify.input'
			),
			{ target: { value: '123456' } }
		);
		clickButton('twoFactorAuth.setupDialog.action.confirm');

		await waitFor(() => expect(onSetupAborted).toHaveBeenCalledTimes(1));
		expect(
			await screen.findByText(
				'twoFactorAuth.setupDialog.app.success.title'
			)
		).toBeTruthy();
		expect(
			screen.queryByText('twoFactorAuth.setupDialog.error.appSetup')
		).toBeNull();
	});

	it('notifies the parent when app activation fails', async () => {
		apiPutTwoFactorAuthAppMock.mockRejectedValue(new Error('BAD_REQUEST'));
		const { onSetupAborted } = renderDialog();

		await screen.findByText('twoFactorAuth.setupDialog.decision.app');
		clickButton('twoFactorAuth.setupDialog.decision.app');
		clickButton('twoFactorAuth.setupDialog.app.install.done');
		clickButton('twoFactorAuth.setupDialog.action.next');
		fireEvent.change(
			await screen.findByLabelText(
				'twoFactorAuth.setupDialog.app.verify.input'
			),
			{ target: { value: '123456' } }
		);
		clickButton('twoFactorAuth.setupDialog.action.confirm');

		await waitFor(() => expect(onSetupAborted).toHaveBeenCalledTimes(1));
		expect(
			await screen.findByText(
				'twoFactorAuth.setupDialog.error.invalidCode'
			)
		).toBeTruthy();
	});

	it('says why the app option cannot be chosen while app 2FA is already active', async () => {
		renderDialog({ currentType: TWO_FACTOR_TYPES.APP });

		const appButton = await screen.findByRole('button', {
			name: 'twoFactorAuth.setupDialog.decision.app'
		});
		expect(appButton.hasAttribute('disabled')).toBe(true);
		const hint = screen.getByText(
			'twoFactorAuth.setupDialog.decision.appActive'
		);
		expect(hint.getAttribute('role')).toBe('status');
		// The disabled button and the dialog itself both point at the hint, so it is read out.
		expect(appButton.getAttribute('aria-describedby')).toBe(hint.id);
		expect(
			screen.getByRole('dialog').getAttribute('aria-describedby')
		).toContain(hint.id);
		expect(
			screen.queryByText('twoFactorAuth.setupDialog.decision.emailActive')
		).toBeNull();
	});

	it('says the same for an already active e-mail method', async () => {
		renderDialog({ currentType: TWO_FACTOR_TYPES.EMAIL });

		const hint = await screen.findByText(
			'twoFactorAuth.setupDialog.decision.emailActive'
		);
		const emailButton = screen.getByRole('button', {
			name: 'twoFactorAuth.setupDialog.decision.email'
		});
		expect(emailButton.getAttribute('aria-describedby')).toBe(hint.id);
		expect(
			screen
				.getByRole('button', {
					name: 'twoFactorAuth.setupDialog.decision.app'
				})
				.getAttribute('aria-describedby')
		).toBeNull();
	});

	it('disables only after the password and code of the active factor (ORISO-Admin#940)', async () => {
		const { onDisable } = renderDialog({
			canDisable: true,
			currentType: TWO_FACTOR_TYPES.APP
		});

		await screen.findByText('twoFactorAuth.setupDialog.action.disable');
		clickButton('twoFactorAuth.setupDialog.action.disable');
		expect(screen.getByTestId('remove-factor').dataset.type).toBe('APP');
		expect(onDisable).not.toHaveBeenCalled();

		clickButton('confirmed with password and code');
		await waitFor(() => expect(onDisable).toHaveBeenCalledTimes(1));
	});

	it('removes the active factor, confirmed, before switching to the other method', async () => {
		const onFactorRemoved = vi.fn();
		renderDialog({
			canDisable: true,
			currentType: TWO_FACTOR_TYPES.APP,
			onFactorRemoved
		});

		await screen.findByText('twoFactorAuth.setupDialog.decision.email');
		clickButton('twoFactorAuth.setupDialog.decision.email');
		expect(screen.getByTestId('remove-factor')).toBeTruthy();
		expect(apiPutTwoFactorAuthEmailMock).not.toHaveBeenCalled();

		clickButton('confirmed with password and code');
		expect(
			await screen.findByLabelText(
				'twoFactorAuth.setupDialog.email.select.input'
			)
		).toBeTruthy();
		expect(onFactorRemoved).toHaveBeenCalledTimes(1);
	});

	it('keeps the decision when the removal is cancelled', async () => {
		renderDialog({ canDisable: true, currentType: TWO_FACTOR_TYPES.APP });

		await screen.findByText('twoFactorAuth.setupDialog.decision.email');
		clickButton('twoFactorAuth.setupDialog.decision.email');
		clickButton('cancel removal');

		expect(
			await screen.findByText('twoFactorAuth.setupDialog.decision.title')
		).toBeTruthy();
		expect(screen.queryByTestId('remove-factor')).toBeNull();
	});

	it('says to remove the active method first when the server still has one', async () => {
		apiPutTwoFactorAuthAppMock.mockRejectedValue(
			new Error('SECOND_FACTOR_ALREADY_ACTIVE')
		);
		renderDialog();

		await screen.findByText('twoFactorAuth.setupDialog.decision.app');
		clickButton('twoFactorAuth.setupDialog.decision.app');
		clickButton('twoFactorAuth.setupDialog.app.install.done');
		clickButton('twoFactorAuth.setupDialog.action.next');
		fireEvent.change(
			await screen.findByLabelText(
				'twoFactorAuth.setupDialog.app.verify.input'
			),
			{ target: { value: '123456' } }
		);
		clickButton('twoFactorAuth.setupDialog.action.confirm');

		expect(
			await screen.findByText(
				'twoFactorAuth.setupDialog.error.factorActive'
			)
		).toBeTruthy();
	});
});

describe('email collection permission', () => {
	afterEach(() => {
		cleanup();
		vi.clearAllMocks();
		emailPermission.allowed = true;
		deleteCookieByName('keycloak');
	});

	it('does not offer a new email factor when collection is forbidden and no address exists', async () => {
		emailPermission.allowed = false;
		renderDialog({ email: '' });
		await screen.findByText('twoFactorAuth.setupDialog.decision.title');
		expect(
			screen.getByRole<HTMLButtonElement>('button', {
				name: 'twoFactorAuth.setupDialog.decision.email'
			}).disabled
		).toBe(true);
		expect(apiPutTwoFactorAuthEmailMock).not.toHaveBeenCalled();
		emailPermission.allowed = true;
		deleteCookieByName('keycloak');
	});
	it('preserves setup using the unchanged stored address while collection is forbidden', async () => {
		emailPermission.allowed = false;
		renderDialog();
		await screen.findByText('twoFactorAuth.setupDialog.decision.title');
		clickButton('twoFactorAuth.setupDialog.decision.email');
		const field = await screen.findByLabelText<HTMLInputElement>(
			'twoFactorAuth.setupDialog.email.select.input'
		);
		expect(field.readOnly).toBe(true);
		clickButton('twoFactorAuth.setupDialog.action.next');
		await waitFor(() =>
			expect(apiPutTwoFactorAuthEmailMock).toHaveBeenCalledWith(
				'maxmuster@email.de'
			)
		);
		emailPermission.allowed = true;
		deleteCookieByName('keycloak');
	});

	it('withdraws a changed pending email when policy is revoked and never advances from the old response', async () => {
		let finish: () => void;
		apiPutTwoFactorAuthEmailMock.mockReturnValueOnce(
			new Promise<void>((resolve) => {
				finish = resolve;
			})
		);
		const { refresh } = renderDialog();
		await screen.findByText('twoFactorAuth.setupDialog.decision.title');
		clickButton('twoFactorAuth.setupDialog.decision.email');
		fireEvent.change(
			screen.getByLabelText(
				'twoFactorAuth.setupDialog.email.select.input'
			),
			{ target: { value: 'new@example.test' } }
		);
		clickButton('twoFactorAuth.setupDialog.action.next');
		await waitFor(() =>
			expect(apiPutTwoFactorAuthEmailMock).toHaveBeenCalledWith(
				'new@example.test'
			)
		);
		emailPermission.allowed = false;
		refresh();
		await waitFor(() =>
			expect(
				screen.queryByLabelText(
					'twoFactorAuth.setupDialog.email.select.input'
				)
			).toBeNull()
		);
		finish();
		await waitFor(() =>
			expect(
				screen.queryByLabelText(
					'twoFactorAuth.setupDialog.email.connect.input'
				)
			).toBeNull()
		);
		expect(apiPostTwoFactorAuthEmailWithCodeMock).not.toHaveBeenCalled();
	});
});

describe('email setup request ownership', () => {
	afterEach(() => {
		cleanup();
		vi.clearAllMocks();
		emailPermission.allowed = true;
		deleteCookieByName('keycloak');
	});
	const held = () => {
		let resolve: () => void, reject: (reason: Error) => void;
		const promise = new Promise<void>((yes, no) => {
			resolve = yes;
			reject = no;
		});
		return {
			promise,
			resolve: () => resolve(),
			reject: (reason: Error) => reject(reason)
		};
	};
	it('does not let an old send rejection overwrite or unlock a reopened pending request', async () => {
		const old = held(),
			fresh = held();
		apiPutTwoFactorAuthEmailMock
			.mockReturnValueOnce(old.promise)
			.mockReturnValueOnce(fresh.promise);
		const { refresh } = renderDialog();
		await screen.findByText('twoFactorAuth.setupDialog.decision.title');
		clickButton('twoFactorAuth.setupDialog.decision.email');
		clickButton('twoFactorAuth.setupDialog.action.next');
		refresh({ open: false });
		refresh({ open: true });
		await screen.findByText('twoFactorAuth.setupDialog.decision.title');
		clickButton('twoFactorAuth.setupDialog.decision.email');
		clickButton('twoFactorAuth.setupDialog.action.next');
		await act(async () => old.reject(new Error('old request')));
		expect(
			screen.queryByText('twoFactorAuth.setupDialog.error.emailSend')
		).toBeNull();
		expect(
			screen.getByRole<HTMLButtonElement>('button', {
				name: 'twoFactorAuth.setupDialog.action.next'
			}).disabled
		).toBe(true);
		await act(async () => fresh.resolve());
		expect(
			await screen.findByLabelText(
				'twoFactorAuth.setupDialog.email.connect.input'
			)
		).toBeTruthy();
	});
	it.each(['encourage', 'completion'] as const)(
		'does not finish a closed email lifetime during %s',
		async (stage) => {
			const pending = held();
			apiPutTwoFactorAuthEmailMock.mockResolvedValue(undefined);
			apiPostTwoFactorAuthEmailWithCodeMock.mockResolvedValue(undefined);
			apiPatchTwoFactorAuthEncourageMock.mockReturnValue(
				stage === 'encourage' ? pending.promise : Promise.resolve()
			);
			const complete = vi.fn(() =>
				stage === 'completion' ? pending.promise : Promise.resolve()
			);
			const { refresh, onSetupAborted } = renderDialog({
				onSetupComplete: complete
			});
			await screen.findByText('twoFactorAuth.setupDialog.decision.title');
			clickButton('twoFactorAuth.setupDialog.decision.email');
			clickButton('twoFactorAuth.setupDialog.action.next');
			fireEvent.change(
				await screen.findByLabelText(
					'twoFactorAuth.setupDialog.email.connect.input'
				),
				{ target: { value: '123456' } }
			);
			clickButton('twoFactorAuth.setupDialog.action.confirm');
			await waitFor(() =>
				expect(
					stage === 'encourage'
						? apiPatchTwoFactorAuthEncourageMock
						: complete
				).toHaveBeenCalled()
			);
			refresh({ open: false });
			refresh({ open: true });
			if (stage === 'completion')
				await act(async () =>
					pending.reject(new Error('old completion'))
				);
			else await act(async () => pending.resolve());
			if (stage === 'encourage') expect(complete).not.toHaveBeenCalled();
			expect(onSetupAborted).not.toHaveBeenCalled();
			expect(
				screen.queryByText(
					'twoFactorAuth.setupDialog.email.success.title'
				)
			).toBeNull();
			expect(
				screen.getByText('twoFactorAuth.setupDialog.decision.title')
			).toBeTruthy();
		}
	);
	it('does not release a pending APP write when email collection is refreshed', async () => {
		const app = held();
		apiPutTwoFactorAuthAppMock.mockReturnValueOnce(app.promise);
		const { refresh } = renderDialog();
		await screen.findByText('twoFactorAuth.setupDialog.decision.app');
		clickButton('twoFactorAuth.setupDialog.decision.app');
		clickButton('twoFactorAuth.setupDialog.app.install.done');
		clickButton('twoFactorAuth.setupDialog.action.next');
		fireEvent.change(
			await screen.findByLabelText(
				'twoFactorAuth.setupDialog.app.verify.input'
			),
			{ target: { value: '123456' } }
		);
		clickButton('twoFactorAuth.setupDialog.action.confirm');
		await waitFor(() =>
			expect(apiPutTwoFactorAuthAppMock).toHaveBeenCalledTimes(1)
		);
		emailPermission.allowed = false;
		refresh();
		expect(
			screen.getByRole<HTMLButtonElement>('button', {
				name: 'twoFactorAuth.setupDialog.action.confirm'
			}).disabled
		).toBe(true);
		await act(async () => app.resolve());
	});
	it.each(['same identity refresh', 'A-B-A identity transition'] as const)(
		'keeps the exact postcommit identity lifetime through %s',
		async (transition) => {
			const token = (sub: string, serial: number) =>
				`h.${btoa(JSON.stringify({ sub, tenantId: 1, iat: serial }))}.s`;
			setValueInCookie('keycloak', token('A', 1));
			const pending = held();
			apiPatchTwoFactorAuthEncourageMock.mockReturnValueOnce(
				pending.promise
			);
			apiPutTwoFactorAuthEmailMock.mockResolvedValue(undefined);
			apiPostTwoFactorAuthEmailWithCodeMock.mockResolvedValue(undefined);
			const { onSetupComplete } = renderDialog();
			await screen.findByText('twoFactorAuth.setupDialog.decision.email');
			clickButton('twoFactorAuth.setupDialog.decision.email');
			clickButton('twoFactorAuth.setupDialog.action.next');
			fireEvent.change(
				await screen.findByLabelText(
					'twoFactorAuth.setupDialog.email.connect.input'
				),
				{ target: { value: '123456' } }
			);
			clickButton('twoFactorAuth.setupDialog.action.confirm');
			await waitFor(() =>
				expect(apiPatchTwoFactorAuthEncourageMock).toHaveBeenCalled()
			);
			act(() => {
				if (transition === 'A-B-A identity transition')
					setValueInCookie('keycloak', token('B', 2));
				setValueInCookie('keycloak', token('A', 3));
			});
			await act(async () => pending.resolve());
			expect(onSetupComplete).toHaveBeenCalledTimes(
				transition === 'same identity refresh' ? 1 : 0
			);
			deleteCookieByName('keycloak');
		}
	);
});
