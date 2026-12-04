// @vitest-environment oriso-jsdom
import * as React from 'react';
import { createContext } from 'react';
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { NotificationsContext, UserDataContext } from '../../globalState';
import { copyTextToClipboard } from '../../utils/clipboardHelpers';
import { apiPutConsultantData } from '../../api/apiPutConsultantData';
import { ConsultantInformation } from './ConsultantInformation';

vi.mock('../../globalState', () => ({
	UserDataContext: createContext(null),
	NotificationsContext: createContext(null),
	AUTHORITIES: { CONSULTANT_DEFAULT: 'consultant' },
	hasUserAuthority: (
		authority: string,
		user: { grantedAuthorities?: string[] }
	) => !!user.grantedAuthorities?.includes(authority),
	NOTIFICATION_TYPE_SUCCESS: 'success',
	NOTIFICATION_TYPE_ERROR: 'error'
}));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));
vi.mock('../../hooks/useAppConfig', () => ({
	useAppConfig: () => ({
		urls: { registration: 'https://beratung.example.org/registration' }
	})
}));
vi.mock('../../utils/clipboardHelpers', () => ({
	copyTextToClipboard: vi.fn(async (_content, callback) => callback?.())
}));
vi.mock('../../api/apiPutConsultantData', () => ({
	apiPutConsultantData: vi.fn()
}));
vi.mock('../qrCodeShareDialog/QrCodeShareDialog', () => ({
	QrCodeShareDialog: (props: { open: boolean; url: string }) =>
		props.open ? <div data-testid="qr-dialog">{props.url}</div> : null
}));
vi.mock('../../hooks/useResponsive', () => ({
	useResponsive: () => ({ untilL: false })
}));
vi.mock('./ProfileAvatarChoice', () => ({ ProfileAvatarChoice: () => null }));
vi.mock('./DisplayNameSettings', () => ({
	DisplayNameSettings: (props: { embedded?: boolean }) => (
		<div
			data-testid="display-name"
			data-embedded={String(props.embedded)}
		/>
	)
}));
vi.mock('../editableData/EditableData', () => ({
	EditableData: (props) => (
		<input
			aria-label={props.label}
			defaultValue={props.initialValue}
			disabled={props.isDisabled}
			maxLength={props.maxLength}
			onChange={(event) => props.onValueIsValid(event.target.value)}
		/>
	)
}));

const LINK = 'https://beratung.example.org/registration?cid=qa-shazia-2810';
const notify = vi.fn();

const mount = (user: Record<string, unknown> = {}) =>
	render(
		<UserDataContext.Provider
			value={
				{
					userData: {
						userId: '65c1095e-b977-493a-a34f-064b729d1d6c',
						publicSlug: 'qa-shazia-2810',
						grantedAuthorities: ['consultant'],
						...user
					},
					reloadUserData: vi.fn()
				} as never
			}
		>
			<NotificationsContext.Provider
				value={{ addNotification: notify } as never}
			>
				<ConsultantInformation />
			</NotificationsContext.Provider>
		</UserDataContext.Provider>
	);

const copyButton = () =>
	screen.getByRole('button', {
		name: 'profile.data.personal.registrationLink.title'
	});

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
	vi.restoreAllMocks();
});

describe('personal contact link (ORISO-UserService#1534)', () => {
	it('shows the full link built from the active link name', () => {
		mount();

		expect(screen.getByText(LINK).textContent).toBe(LINK);
	});

	it('shows the UUID link while no link name is active', () => {
		mount({ publicSlug: undefined });

		const uuidLink =
			'https://beratung.example.org/registration?cid=65c1095e-b977-493a-a34f-064b729d1d6c';
		expect(screen.getByText(uuidLink).textContent).toBe(uuidLink);
	});

	it('copies the link with the Clipboard API and confirms it', async () => {
		const writeText = vi.fn().mockResolvedValue(undefined);
		Object.defineProperty(navigator, 'clipboard', {
			configurable: true,
			value: { writeText }
		});
		mount();

		fireEvent.click(copyButton());

		await waitFor(() =>
			expect(notify).toHaveBeenCalledWith(
				expect.objectContaining({ notificationType: 'success' })
			)
		);
		expect(writeText).toHaveBeenCalledWith(LINK);
		expect(copyTextToClipboard).not.toHaveBeenCalled();
	});

	it('falls back to the legacy copy when the Clipboard API is refused', async () => {
		Object.defineProperty(navigator, 'clipboard', {
			configurable: true,
			value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) }
		});
		mount();

		fireEvent.click(copyButton());

		await waitFor(() =>
			expect(copyTextToClipboard).toHaveBeenCalledWith(
				LINK,
				expect.any(Function)
			)
		);
		await waitFor(() => expect(notify).toHaveBeenCalled());
	});
});

describe('public profile card (#2734)', () => {
	it('puts the display name, the picture and the contact link in one card', () => {
		mount();

		expect(
			screen.getByRole('region', {
				name: 'profile.data.publicProfile.appearanceTitle'
			})
		).toBeTruthy();
		expect(
			screen.getByTestId('display-name').getAttribute('data-embedded')
		).toBe('true');
		expect(
			screen.getByRole('region', {
				name: 'profile.data.publicProfile.linkTitle'
			})
		).toBeTruthy();
	});
});

describe('contact link card (one link, its name right under it)', () => {
	it('explains what the link is for and labels the copyable field', () => {
		mount();

		expect(
			screen.getByText(
				'profile.data.personal.registrationLink.description'
			)
		).toBeTruthy();
		expect(
			screen.getByText('profile.data.personal.registrationLink.label')
		).toBeTruthy();
		expect(screen.getByTestId('copy-link-field-url').textContent).toBe(
			LINK
		);
	});

	it('opens the QR dialog for the same link', () => {
		mount();

		fireEvent.click(
			screen.getByRole('button', {
				name: 'profile.data.personal.registrationLink.qr'
			})
		);

		expect(screen.getByTestId('qr-dialog').textContent).toBe(LINK);
	});

	it('explains the link name while nothing is pending', () => {
		mount();

		expect(screen.getByTestId('publicSlug-status').textContent).toBe(
			'profile.data.publicSlug.hint'
		);
	});

	it('says a pending name is waiting while the link above still applies', () => {
		mount({
			publicSlug: undefined,
			pendingPublicSlug: 'team-2',
			publicSlugStatus: 'PENDING'
		});

		expect(screen.getByTestId('publicSlug-status').textContent).toBe(
			'profile.data.publicSlug.status.pending'
		);
		expect(screen.getByTestId('copy-link-field-url').textContent).toBe(
			'https://beratung.example.org/registration?cid=65c1095e-b977-493a-a34f-064b729d1d6c'
		);
	});
});

describe('link name validation (ORISO-UserService#1534)', () => {
	const editTo = (value: string) => {
		fireEvent.click(
			screen.getByRole('button', {
				name: 'profile.data.edit.button.changeField'
			})
		);
		fireEvent.change(
			screen.getByRole('textbox', {
				name: 'profile.data.publicSlug.input'
			}),
			{ target: { value } }
		);
	};
	// The shared Button marks item.disabled with a class, not the attribute.
	const saveButton = () =>
		screen.getByText('profile.data.edit.button.save').closest('button')!;

	// ORISO-UserService#1543
	it('limits the link name input to 50 characters', () => {
		mount();
		fireEvent.click(
			screen.getByRole('button', {
				name: 'profile.data.edit.button.changeField'
			})
		);

		expect(
			screen
				.getByRole('textbox', { name: 'profile.data.publicSlug.input' })
				.getAttribute('maxLength')
		).toBe('50');
	});

	it('keeps saving disabled for a pasted name longer than 50 characters', () => {
		mount({ publicSlug: 'qa-shazia-test' });

		editTo('a'.repeat(51));

		expect(saveButton().className).toContain('button__item--disabled');
	});

	it('allows saving a name with digits', () => {
		mount({ publicSlug: 'qa-shazia-test' });

		editTo('qa-shazia-2810');

		expect(saveButton().className).not.toContain('button__item--disabled');
	});

	it.each(['-qa', 'qa-', 'qa--2810', 'qa shazia', 'qa_2810'])(
		'keeps saving disabled for "%s"',
		(value) => {
			mount({ publicSlug: 'qa-shazia-test' });

			editTo(value);

			expect(saveButton().className).toContain('button__item--disabled');
		}
	);
	// A second save of a valid name answered 403 and showed "check the format".
	it.each([
		[
			'409 (name taken)',
			() => new Response(null, { status: 409 }),
			'profile.data.publicSlug.notification.errorTaken'
		],
		[
			'400 (format)',
			() => new Error('BAD_REQUEST'),
			'profile.data.publicSlug.notification.error'
		],
		[
			'403 or any other failure',
			() => new Error('CATCH_ALL'),
			'profile.data.publicSlug.notification.errorRetry'
		]
	])('names the cause of a failed save: %s', async (_case, failure, text) => {
		vi.mocked(apiPutConsultantData).mockRejectedValueOnce(failure());
		mount({ publicSlug: 'qa-shazia-test' });

		editTo('qa-shazia-2810');
		fireEvent.click(saveButton());

		await waitFor(() =>
			expect(notify).toHaveBeenCalledWith(
				expect.objectContaining({ notificationType: 'error', text })
			)
		);
	});
});
