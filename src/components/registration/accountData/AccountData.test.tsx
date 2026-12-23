// @vitest-environment oriso-jsdom
import {
	geometryOfAskerName,
	personsOfAskerName
} from '../../../utils/anonName/setNames';
import * as React from 'react';
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { AccountData } from './AccountData';
import { clearDepartmentLegalCache } from '../../../api/apiGetDepartmentLegal';
import { LegalLinksContext } from '../../../globalState/provider/LegalLinksProvider';
import { LocaleContext } from '../../../globalState/context/LocaleContext';
import { RegistrationContext } from '../../../globalState/provider/RegistrationProvider';
import { TenantContext } from '../../../globalState/provider/TenantProvider';
import { TenantDataInterface } from '../../../globalState/interfaces';
import {
	clearAccountDataDraft,
	getAccountDataDraft,
	setAccountDataDraft
} from './accountDataDraft';
import { generatePseudonym } from '../../../utils/pseudonymGenerator';
import * as pseudonyms from '../../../utils/pseudonymGenerator';
import {
	avatarFilesOfSet,
	setActiveAvatarSets
} from '../../../utils/avatarSets';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string) => key
	})
}));

vi.mock('../../../api/apiGetIsUsernameAvailable', () => ({
	apiGetIsUsernameAvailable: vi.fn().mockResolvedValue(true)
}));

vi.mock('../../../api/apiGetConsentText', () => ({
	apiGetConsentText: vi.fn().mockResolvedValue({
		status: 'ok',
		consentText: null
	})
}));

// RegistrationProvider.tsx also imports the other registration steps
// (AgencySelection etc.), which transitively pull in lottie-web — unrelated
// to this component. Only the context itself is needed here.
vi.mock('../../../globalState/provider/RegistrationProvider', async () => {
	const ReactModule = await import('react');

	return {
		RegistrationContext: ReactModule.createContext({})
	};
});

afterEach(() => {
	cleanup();
	clearAccountDataDraft();
	clearDepartmentLegalCache();
	vi.restoreAllMocks();
	vi.clearAllMocks();
});

const tenantWith = (
	settings: Partial<TenantDataInterface['settings']>
): TenantDataInterface =>
	({
		id: 1,
		name: 'test',
		theming: {} as never,
		content: {} as never,
		settings
	}) as TenantDataInterface;

const renderAccountData = (
	tenant: TenantDataInterface,
	registrationData: Record<string, unknown> = {},
	temporary = false,
	onChange = vi.fn(),
	dataProtection: 'checkbox' | 'snackbar' = 'checkbox',
	conversationType: 'AGENCY_COUNSELLING' | 'SELF_HELP' = 'AGENCY_COUNSELLING'
) =>
	render(
		<LegalLinksContext.Provider
			value={[
				{
					label: 'login.legal.infoText.dataprotection',
					registration: true,
					getUrl: () => 'https://example.test/privacy'
				}
			]}
		>
			<LocaleContext.Provider
				value={{
					locale: 'de',
					initLocale: 'de',
					setLocale: () => {},
					locales: ['de'],
					selectableLocales: ['de']
				}}
			>
				<RegistrationContext.Provider
					value={{
						setDisabledNextButton: () => {},
						registrationData
					}}
				>
					<TenantContext.Provider
						value={{ tenant, setTenant: () => {} }}
					>
						<AccountData
							onChange={onChange}
							dataProtection={dataProtection}
							conversationType={conversationType}
							temporary={temporary}
						/>
					</TenantContext.Provider>
				</RegistrationContext.Provider>
			</LocaleContext.Provider>
		</LegalLinksContext.Provider>
	);

describe('AccountData — configurable email field', () => {
	it('does not collect email or offer email 2FA when account collection is forbidden', () => {
		renderAccountData(
			tenantWith({
				emailVisible: true,
				emailRequired: true,
				featureAskerEmailEnabled: false
			})
		);
		expect(
			screen.queryByLabelText('registration.account.email.label')
		).toBeNull();
		expect(
			screen.queryByLabelText('registration.account.twoFactorAuth.label')
		).toBeNull();
	});

	it('clears a restored email and permits completion despite restored required-email and 2FA settings', async () => {
		setAccountDataDraft({
			identity: generatePseudonym('de'),
			username: 'policy-asker',
			password: 'Sichere-Passphrase9!',
			repeatPassword: 'Sichere-Passphrase9!',
			acceptedConsentBinding: null,
			email: 'restored@example.test',
			twoFactorAuthEnabled: true
		});
		const onChange = vi.fn();
		renderAccountData(
			tenantWith({
				emailVisible: true,
				emailRequired: true,
				featureAskerEmailEnabled: false
			}),
			{},
			false,
			onChange,
			'snackbar'
		);
		await waitFor(() =>
			expect(onChange).toHaveBeenCalledWith({
				username: 'policy-asker',
				password: 'Sichere-Passphrase9!',
				email: undefined
			})
		);
	});

	it('does not render an email field when the tenant has it hidden', () => {
		renderAccountData(tenantWith({ emailVisible: false }));

		expect(
			screen.queryByLabelText('registration.account.email.label')
		).toBeNull();
	});

	it('does not render an email field when the tenant setting is absent', () => {
		renderAccountData(tenantWith({}));

		expect(
			screen.queryByLabelText('registration.account.email.label')
		).toBeNull();
	});

	it('renders an optional email field when the tenant has it visible but not required', () => {
		renderAccountData(
			tenantWith({ emailVisible: true, emailRequired: false })
		);

		const field = screen.getByLabelText('registration.account.email.label');
		expect(field).toBeDefined();
		expect(field.getAttribute('aria-required')).toBe('false');
	});

	it('renders a required email field when the tenant requires it', () => {
		renderAccountData(
			tenantWith({ emailVisible: true, emailRequired: true })
		);

		const field = screen.getByLabelText('registration.account.email.label');
		expect(field.getAttribute('aria-required')).toBe('true');
	});
});

describe('AccountData — optional 2FA toggle', () => {
	it('does not render the 2FA toggle when the tenant has no email field at all', () => {
		renderAccountData(tenantWith({ emailVisible: false }));

		expect(
			screen.queryByLabelText('registration.account.twoFactorAuth.label')
		).toBeNull();
	});

	it('renders the 2FA toggle when the tenant shows an email field', () => {
		renderAccountData(
			tenantWith({ emailVisible: true, emailRequired: false })
		);

		expect(
			screen.getByLabelText('registration.account.twoFactorAuth.label')
		).toBeDefined();
	});

	it('marks the email field as required once 2FA is toggled on, even though the tenant does not require it', () => {
		renderAccountData(
			tenantWith({ emailVisible: true, emailRequired: false })
		);

		const emailField = screen.getByLabelText(
			'registration.account.email.label'
		);
		expect(emailField.getAttribute('aria-required')).toBe('false');

		fireEvent.click(
			screen.getByLabelText('registration.account.twoFactorAuth.label')
		);

		expect(emailField.getAttribute('aria-required')).toBe('true');
	});
});

const agencyWithPublishedDpp = {
	agency: {
		id: 42,
		name: 'Beratungsstelle',
		departments: [{ topicId: 7, hasPublishedDpp: true }]
	},
	mainTopic: { id: 7, name: 'Suchtberatung' }
};

describe('AccountData — department legal accordion', () => {
	it('does not render the Datenschutzhinweise accordion', () => {
		renderAccountData(tenantWith({}), agencyWithPublishedDpp);

		expect(
			document.querySelector('[data-cy="department-legal-consent"]')
		).toBeNull();
		expect(
			screen.queryByText('Datenschutzhinweise der Beratungsstelle')
		).toBeNull();
		expect(
			screen.queryByText('registration.agency.legal.headline')
		).toBeNull();
	});
});

/**
 * A temporary join mints a password nobody ever sees. Switching back to
 * "Konto anlegen" used to leave it in both fields, masked: the person then
 * created a permanent account with a password they could not recover, and the
 * sentence that warned them was gone with the temporary mode (review on
 * ORISO-Frontend#1333, 2026-09-07).
 */
describe('AccountData — leaving the temporary join', () => {
	it('does not hand the minted password to the permanent account', () => {
		const view = renderAccountData(tenantWith({}), {}, true);

		view.rerender(
			<LegalLinksContext.Provider value={[]}>
				<LocaleContext.Provider
					value={{
						locale: 'de',
						initLocale: 'de',
						setLocale: () => {},
						locales: ['de'],
						selectableLocales: ['de']
					}}
				>
					<RegistrationContext.Provider
						value={{
							setDisabledNextButton: () => {},
							registrationData: {}
						}}
					>
						<TenantContext.Provider
							value={{
								tenant: tenantWith({}),
								setTenant: () => {}
							}}
						>
							<AccountData
								onChange={() => {}}
								temporary={false}
							/>
						</TenantContext.Provider>
					</RegistrationContext.Provider>
				</LocaleContext.Provider>
			</LegalLinksContext.Provider>
		);

		const passwordFields = Array.from(
			document.querySelectorAll('input[type="password"]')
		) as HTMLInputElement[];
		expect(passwordFields.length).toBeGreaterThan(0);
		passwordFields.forEach((field) => expect(field.value).toBe(''));
	});
});

/*
 * ADR-039 (Frank, 1 Dec 2026) overrules #1025: the User-ID is the only name
 * and the animal is read from it, so a new User-ID brings its own animal and
 * "Avatar" changes only the colours.
 */
it('rolling the login suggestion brings the animal the new User-ID names (ADR-039)', () => {
	renderAccountData(tenantWith({}));
	const initial = getAccountDataDraft().identity;
	const otter = {
		...initial,
		displayName: 'freundlicher Otter Kim',
		animalLabel: 'Otter',
		name: 'Kim',
		avatar: { file: 'otter.svg', bg: '#000000', iconColor: '#ffffff' }
	};
	vi.spyOn(pseudonyms, 'regeneratePseudonym').mockReturnValue(otter);
	fireEvent.click(
		screen.getByRole('button', {
			name: /registration.account.suggest.username/
		})
	);
	const draft = getAccountDataDraft();
	expect(draft.identity.avatar).toEqual(otter.avatar);
	expect(draft.generatedUsername).toMatch(/^otter_kim_\d{4}$/);
});

it('"Avatar" changes the colours but never the animal of the User-ID (ADR-039)', () => {
	renderAccountData(tenantWith({}));
	const before = getAccountDataDraft();
	fireEvent.click(
		screen.getByRole('button', {
			name: /registration.account.suggest.avatar/
		})
	);
	const draft = getAccountDataDraft();
	expect(draft.identity.avatar.file).toBe(before.identity.avatar.file);
	expect(draft.generatedUsername).toBe(before.generatedUsername);
});

describe('registration offers no display-name field (#2210)', () => {
	it.each([
		['AGENCY_COUNSELLING', true],
		['AGENCY_COUNSELLING', false],
		['SELF_HELP', true]
	] as const)(
		'%s with typing=%s shows no display name, dice or use-User-ID button',
		(type, editable) => {
			renderAccountData(
				tenantWith({ featureDisplayNameEditable: editable }),
				{},
				false,
				vi.fn(),
				'checkbox',
				type
			);
			expect(
				screen.queryByLabelText('profile.data.displayName')
			).toBeNull();
			expect(
				screen.queryByText('registration.account.displayName.optional')
			).toBeNull();
			expect(
				screen.queryByRole('button', {
					name: 'registration.account.displayName.suggest'
				})
			).toBeNull();
			expect(
				screen.queryByRole('button', {
					name: 'registration.account.displayName.useUsername'
				})
			).toBeNull();
		}
	);
	it('keeps the User-ID read-only when typing is disabled', () => {
		renderAccountData(tenantWith({ featureDisplayNameEditable: false }));
		expect(
			screen.getByLabelText<HTMLInputElement>(
				'registration.account.username.label'
			).readOnly
		).toBe(true);
	});
});

describe('registration context collection permission', () => {
	it.each(['AGENCY_COUNSELLING', 'SELF_HELP'] as const)(
		'hides %s email and email2FA despite visible/required presentation',
		(type) => {
			renderAccountData(
				tenantWith({
					emailVisible: true,
					emailRequired: true,
					featureAskerEmailCollectionAgencyCounsellingEnabled: false,
					featureAskerEmailCollectionSelfHelpEnabled: false
				}),
				{},
				false,
				vi.fn(),
				'checkbox',
				type
			);
			expect(
				screen.queryByLabelText('registration.account.email.label')
			).toBeNull();
			expect(
				screen.queryByLabelText(
					'registration.account.twoFactorAuth.label'
				)
			).toBeNull();
		}
	);
	it('does not apply the self-help collection cap to counselling signup', () => {
		renderAccountData(
			tenantWith({
				emailVisible: true,
				featureAskerEmailCollectionSelfHelpEnabled: false
			})
		);
		expect(
			screen.getByLabelText('registration.account.email.label')
		).toBeDefined();
	});
});

describe('registration submits no display name (#2210)', () => {
	it.each([
		['AGENCY_COUNSELLING', true],
		['AGENCY_COUNSELLING', false],
		['SELF_HELP', true]
	] as const)(
		'%s typing=%s ignores a display name left in an old draft',
		async (type, editable) => {
			const identity = generatePseudonym('de');
			setAccountDataDraft({
				identity,
				generatedUsername: 'generated_login_1234',
				username: 'fixed_login',
				password: 'Sichere-Passphrase9!',
				repeatPassword: 'Sichere-Passphrase9!',
				acceptedConsentBinding: null,
				email: '',
				twoFactorAuthEnabled: false,
				displayName: 'Sichere-Passphrase9!'
			} as Parameters<typeof setAccountDataDraft>[0]);
			const onChange = vi.fn();
			renderAccountData(
				tenantWith({ featureDisplayNameEditable: editable }),
				{},
				false,
				onChange,
				'snackbar',
				type
			);
			await waitFor(() =>
				expect(onChange).toHaveBeenCalledWith(
					expect.objectContaining({
						username: editable
							? 'fixed_login'
							: 'generated_login_1234'
					})
				)
			);
			for (const [data] of onChange.mock.calls) {
				expect(data).not.toHaveProperty('displayName');
			}
		}
	);
});

describe('repeat password matches (W6)', () => {
	it('marks the "identical" helper as success, not as an error', async () => {
		setAccountDataDraft({
			identity: generatePseudonym('de'),
			generatedUsername: 'generated_login_1234',
			username: 'fixed_login',
			password: 'Sichere-Passphrase9!',
			repeatPassword: 'Sichere-Passphrase9!',
			acceptedConsentBinding: null,
			email: '',
			twoFactorAuthEnabled: false
		} as Parameters<typeof setAccountDataDraft>[0]);
		renderAccountData(tenantWith({}));
		const helper = await screen.findByText(
			'registration.account.repeatPassword.success'
		);
		await waitFor(() =>
			expect(
				screen.getByText('registration.account.repeatPassword.success')
					.className
			).toContain('orisoFieldFeedback--success')
		);
		expect(helper.className).not.toContain('Mui-error');
	});
});

describe('the picture comes from the admin-chosen set (ORISO-Admin#1527, slice 5)', () => {
	afterEach(() => setActiveAvatarSets(undefined));

	it('geometry: shows a shape, names it colour + shape, and hands the shape on to be stored', async () => {
		setActiveAvatarSets({ avatarSetAskers: 'geometry' });
		const onChange = vi.fn();
		renderAccountData(tenantWith({}), {}, false, onChange, 'snackbar');
		const draft = getAccountDataDraft();
		expect(avatarFilesOfSet('geometry')).toContain(
			draft.identity.avatar.file
		);
		expect(draft.generatedUsername).toMatch(/^[a-z]+_[a-z0-9_]+_\d{4}$/);
		expect(geometryOfAskerName(draft.generatedUsername)?.colour.hex).toBe(
			draft.identity.avatar.bg
		);
		fireEvent.click(
			screen.getByRole('button', {
				name: /registration.account.suggest.password/
			})
		);
		await waitFor(() =>
			expect(onChange).toHaveBeenLastCalledWith(
				expect.objectContaining({
					avatarId: draft.identity.avatar.file.replace(/\.svg$/, '')
				})
			)
		);
	});

	it('geometry: a draft rolled under animals is renamed, not kept as an animal name', () => {
		const identity = generatePseudonym('de');
		setAccountDataDraft({
			identity,
			generatedUsername: 'maus_pat_9080',
			username: 'maus_pat_9080',
			password: '',
			repeatPassword: '',
			acceptedConsentBinding: null,
			email: '',
			twoFactorAuthEnabled: false
		} as Parameters<typeof setAccountDataDraft>[0]);
		setActiveAvatarSets({ avatarSetAskers: 'geometry' });
		renderAccountData(tenantWith({}));
		const draft = getAccountDataDraft();
		expect(geometryOfAskerName(draft.generatedUsername)).toBeDefined();
		expect(geometryOfAskerName(draft.username)).toBeDefined();
	});

	it('a typed User-ID survives the restore, and the picture follows it', () => {
		setAccountDataDraft({
			identity: generatePseudonym('de'),
			generatedUsername: 'maus_pat_9080',
			username: 'rot_kreuz_1234',
			password: '',
			repeatPassword: '',
			acceptedConsentBinding: null,
			email: '',
			twoFactorAuthEnabled: false
		} as Parameters<typeof setAccountDataDraft>[0]);
		renderAccountData(tenantWith({ featureDisplayNameEditable: true }));
		const draft = getAccountDataDraft();
		expect(draft.username).toBe('rot_kreuz_1234');
		expect(draft.identity.avatar.file).toBe('geometry-cross-1.svg');
	});

	it('geometry: a typed User-ID is kept when the generated one is renamed', () => {
		setAccountDataDraft({
			identity: generatePseudonym('de'),
			generatedUsername: 'maus_pat_9080',
			username: 'mein_name_77',
			password: '',
			repeatPassword: '',
			acceptedConsentBinding: null,
			email: '',
			twoFactorAuthEnabled: false
		} as Parameters<typeof setAccountDataDraft>[0]);
		setActiveAvatarSets({ avatarSetAskers: 'geometry' });
		renderAccountData(tenantWith({ featureDisplayNameEditable: true }));
		const draft = getAccountDataDraft();
		expect(geometryOfAskerName(draft.generatedUsername)).toBeDefined();
		expect(draft.username).toBe('mein_name_77');
	});

	it('geometry: no "Avatar" button for a shape with one drawing', () => {
		setActiveAvatarSets({ avatarSetAskers: 'geometry' });
		renderAccountData(tenantWith({ featureDisplayNameEditable: true }));
		const field = screen.getByLabelText(
			/registration.account.username.label/
		);
		fireEvent.change(field, { target: { value: 'rot_herz_1234' } });
		expect(
			screen.queryByRole('button', {
				name: /registration.account.suggest.avatar/
			})
		).toBeNull();
		fireEvent.change(field, { target: { value: 'rot_kreis_1234' } });
		expect(
			screen.getByRole('button', {
				name: /registration.account.suggest.avatar/
			})
		).toBeTruthy();
	});

	it('persons: "Avatar" shows another person and leaves the User-ID alone', () => {
		setActiveAvatarSets({ avatarSetAskers: 'persons' });
		renderAccountData(tenantWith({}));
		const before = getAccountDataDraft();
		fireEvent.click(
			screen.getByRole('button', {
				name: /registration.account.suggest.avatar/
			})
		);
		const draft = getAccountDataDraft();
		expect(avatarFilesOfSet('persons')).toContain(
			draft.identity.avatar.file
		);
		expect(draft.identity.avatar.file).not.toBe(
			before.identity.avatar.file
		);
		expect(draft.generatedUsername).toBe(before.generatedUsername);
		expect(personsOfAskerName(draft.generatedUsername)?.colour.hex).toBe(
			draft.identity.avatar.bg
		);
	});

	it('animals: nothing is handed on to be stored, as before', async () => {
		const onChange = vi.fn();
		renderAccountData(tenantWith({}), {}, false, onChange, 'snackbar');
		fireEvent.click(
			screen.getByRole('button', {
				name: /registration.account.suggest.password/
			})
		);
		await waitFor(() => expect(onChange).toHaveBeenCalled());
		expect(onChange.mock.lastCall?.[0].avatarId).toBeUndefined();
	});
});
