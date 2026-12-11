import * as React from 'react';
import { useEffect, useRef, useState } from 'react';
import type { UserDataInterface } from '../../globalState/interfaces/UserDataInterface';
import {
	AUTHORITIES,
	ConsultingTypesContext,
	LocaleContext,
	SessionsDataContext,
	TenantContext,
	UserDataContext
} from '../../globalState';

export const consultantUserData = {
	userId: 'consultant-storybook',
	userName: 'beraterin@example.invalid',
	displayName: 'Beraterin ORISO',
	grantedAuthorities: [AUTHORITIES.CONSULTANT_DEFAULT],
	agencies: [],
	appointmentFeatureEnabled: false,
	available: false,
	consultingTypes: {},
	e2eEncryptionEnabled: false,
	emailToggles: [],
	formalLanguage: false,
	hasArchive: true,
	isDisplayNameEditable: true,
	isWalkThroughEnabled: false,
	languages: ['de', 'en'],
	preferredLanguage: 'de',
	userRoles: ['CONSULTANT'],
	termsAndConditionsConfirmation: '',
	dataPrivacyConfirmation: '',
	twoFactorAuth: {
		isEnabled: false,
		isActive: false,
		isShown: false,
		isToBeActivated: false,
		secret: '',
		qrCode: ''
	}
} as any;

export const askerUserData = {
	userId: 'asker-storybook',
	userName: 'ratsuchende@example.invalid',
	displayName: 'Ratsuchende',
	grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT],
	agencies: [],
	appointmentFeatureEnabled: false,
	available: false,
	consultingTypes: {},
	e2eEncryptionEnabled: false,
	emailToggles: [],
	formalLanguage: false,
	hasArchive: false,
	isDisplayNameEditable: true,
	isWalkThroughEnabled: false,
	languages: ['de', 'en'],
	preferredLanguage: 'de',
	userRoles: ['USER'],
	termsAndConditionsConfirmation: '',
	dataPrivacyConfirmation: '',
	twoFactorAuth: {
		isEnabled: false,
		isActive: false,
		isShown: false,
		isToBeActivated: false,
		secret: '',
		qrCode: ''
	}
} as any;

export const consultingTypes = [
	{
		id: 1,
		showAskerProfile: true,
		isVideoCallAllowed: true,
		titles: {
			default: '1-1 Beratung',
			short: '1-1',
			long: '1-1 Beratung',
			welcome: 'Willkommen',
			registrationDropdown: '1-1 Beratung'
		}
	}
] as any;

export const storybookSettings = {
	useOverviewPage: false
} as any;

export function NavigationStoryProviders({
	role,
	liveChatViaSidebar = true,
	displayViaSidebar,
	languageViaSidebar,
	tenantSettings,
	appointmentFeatureEnabled = false,
	languageOptions = ['de', 'en'],
	children
}: {
	role: 'consultant' | 'asker';
	/** Shows the "Meine Termine" rail entry (calendar, FE#1050). */
	appointmentFeatureEnabled?: boolean;
	languageOptions?: string[];
	/**
	 * The consultant's profile preference "Live Chat über Menü Leiste
	 * aktivieren" (UserService `liveChatViaSidebar`). Defaults to on so the
	 * rail stories keep showing the Live Chat toggle.
	 */
	liveChatViaSidebar?: boolean;
	/**
	 * Profile preference "Anzeige in der Menüleiste" (UserService
	 * `displayViaSidebar`, FE#1134). Left out, the field is absent — like a
	 * UserService that does not send it yet — which counts as pinned.
	 */
	displayViaSidebar?: boolean | null;
	/** "Sprache in der Menüleiste"; left out = field absent = pinned. */
	languageViaSidebar?: boolean | null;
	/** Extra Träger settings, e.g. "Direkteinladung erlauben" (#1894). */
	tenantSettings?: Record<string, unknown>;
	children: React.ReactNode;
}) {
	const [userData, setUserData] = useState(() => {
		const base =
			role === 'consultant'
				? {
						...consultantUserData,
						liveChatViaSidebar,
						appointmentFeatureEnabled
					}
				: { ...askerUserData, appointmentFeatureEnabled };
		// Left out, a pin is absent from the profile, like a UserService
		// that does not send it yet.
		const pins: Pick<
			UserDataInterface,
			'displayViaSidebar' | 'languageViaSidebar'
		> = {};
		if (displayViaSidebar !== undefined)
			pins.displayViaSidebar = displayViaSidebar;
		if (languageViaSidebar !== undefined)
			pins.languageViaSidebar = languageViaSidebar;
		return { ...base, ...pins };
	});

	/*
	 * Cleared before first child paint: the preference lives in the profile
	 * now, and a stale browser key would trigger the one-time migration.
	 */
	const previousLiveChatKeys = useRef<
		| {
				availability: string | null;
				viaSidebar: string | null;
		  }
		| undefined
	>(undefined);
	if (previousLiveChatKeys.current === undefined) {
		try {
			previousLiveChatKeys.current = {
				availability: localStorage.getItem(
					'oriso_liveChatAvailability'
				),
				viaSidebar: localStorage.getItem('oriso_liveChatViaSidebar')
			};
			localStorage.removeItem('oriso_liveChatAvailability');
			localStorage.removeItem('oriso_liveChatViaSidebar');
		} catch {
			previousLiveChatKeys.current = {
				availability: null,
				viaSidebar: null
			};
		}
	}

	useEffect(() => {
		return () => {
			const previous = previousLiveChatKeys.current;
			if (!previous) {
				return;
			}
			try {
				if (previous.availability == null) {
					localStorage.removeItem('oriso_liveChatAvailability');
				} else {
					localStorage.setItem(
						'oriso_liveChatAvailability',
						previous.availability
					);
				}
				if (previous.viaSidebar == null) {
					localStorage.removeItem('oriso_liveChatViaSidebar');
				} else {
					localStorage.setItem(
						'oriso_liveChatViaSidebar',
						previous.viaSidebar
					);
				}
			} catch {
				/* Storybook cleanup only. */
			}
		};
	}, []);

	return (
		<UserDataContext.Provider
			value={{
				userData,
				setUserData,
				reloadUserData: async () => userData
			}}
		>
			<ConsultingTypesContext.Provider
				value={{
					consultingTypes,
					setConsultingTypes: () => {}
				}}
			>
				<SessionsDataContext.Provider
					value={{
						ready: true,
						sessions: [],
						dispatch: () => {}
					}}
				>
					<TenantContext.Provider
						value={{
							updateTenantSettings: () => {},
							tenant: {
								id: 1,
								name: 'ORISO Storybook',
								settings: {
									featureToolsEnabled: false,
									...tenantSettings
								}
							} as any,
							setTenant: () => {}
						}}
					>
						<LocaleContext.Provider
							value={{
								locale: 'de',
								locales: languageOptions,
								selectableLocales: languageOptions,
								setLocale: () => {},
								initLocale: 'de'
							}}
						>
							{children}
						</LocaleContext.Provider>
					</TenantContext.Provider>
				</SessionsDataContext.Provider>
			</ConsultingTypesContext.Provider>
		</UserDataContext.Provider>
	);
}
