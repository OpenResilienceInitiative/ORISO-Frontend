import * as React from 'react';
import { Suspense, useContext, useMemo } from 'react';
import { Loading } from './Loading';
import { Routes, Route, Navigate, Outlet, useLocation } from 'react-router-dom';
import { RouterConfigUser, RouterConfigConsultant } from './RouterConfig';
import { SupervisorReturns } from '../managePeople/SupervisorReturns';
import { AbsenceHandler } from './AbsenceHandler';
import {
	UserDataContext,
	hasUserAuthority,
	AUTHORITIES,
	ConsultingTypesContext,
	E2EEProvider
} from '../../globalState';
import { PersonalDisplayEntry } from '../../features/personal-display/PersonalDisplayEntry';
import { usePersonalDisplay } from '../../features/personal-display/PersonalDisplayProvider';
import { NavigationBar } from './NavigationBar';
import { SectionFavicon } from './sectionFavicon/SectionFavicon';
import { PlatformLegalLinks } from '../legalLinks/PlatformLegalLinks';
import { Header } from '../header/Header';
import { ReleaseNote } from '../releaseNote/ReleaseNote';
import { Walkthrough } from '../walkthrough/Walkthrough';
import { TourLauncherFab } from '../productTour/launcher/TourLauncherFab';
import { PracticeSurface } from '../../practice/PracticeSurface';
import { TwoFactorNag } from '../twoFactorAuth/TwoFactorNag';
import { useAppConfig } from '../../hooks/useAppConfig';
import { useAskerHasAssignedConsultant } from '../../hooks/useAskerHasAssignedConsultant';
import { TermsAndConditions } from '../termsandconditions/TermsAndConditions';
import NotFound from '../notFound/NotFound';
import { SessionsZone } from './SessionsZone';
import { LocaleContext } from '../../globalState';
import {
	useAddonRegistry,
	useAddonRegistryLoader
} from '../../addons/addonRegistry';
import { addonNavigationItems } from '../../addons/addonNavigation';
import { AddonPage } from '../../addons/AddonPage';
import { toV7Paths } from '../../utils/routeHelpers';

interface RoutingProps {
	logout?: Function;
}

export const Routing = (props: RoutingProps) => {
	const { available: personalDisplayAvailable } = usePersonalDisplay();
	const location = useLocation();
	const settings = useAppConfig();
	const { userData } = useContext(UserDataContext);
	const { consultingTypes } = useContext(ConsultingTypesContext);
	const hasAssignedConsultant = useAskerHasAssignedConsultant();
	const { locale } = useContext(LocaleContext);
	useAddonRegistryLoader(userData?.userId);
	const addonRegistry = useAddonRegistry();

	const routerConfig = useMemo(() => {
		const consultant = hasUserAuthority(
			AUTHORITIES.CONSULTANT_DEFAULT,
			userData
		);
		const base = consultant
			? RouterConfigConsultant(settings)
			: RouterConfigUser(settings, hasAssignedConsultant);
		const addonItems = addonNavigationItems(
			addonRegistry.addons,
			consultant ? 'consultant.navigation' : 'asker.navigation',
			locale
		);
		return addonItems.length === 0
			? base
			: { ...base, navigation: [...base.navigation, ...addonItems] };
	}, [
		userData,
		settings,
		hasAssignedConsultant,
		addonRegistry.addons,
		locale
	]);

	const isConsultant = hasUserAuthority(
		AUTHORITIES.CONSULTANT_DEFAULT,
		userData
	);
	const defaultSessionsPath =
		'/sessions/' +
		(isConsultant ? 'consultant/sessionPreview' : 'user/view');

	const useEmbeddedNotificationsLayout =
		new URLSearchParams(location.search).get('embeddedNotifications') ===
		'1';

	// Child routes of the pathless layout route take relative paths.
	const rel = (path: string) => path.replace(/^\//, '');
	const logout = () => props.logout();

	return (
		<Routes>
			{/* Plain routes render WITHOUT the app shell (no NavigationBar). */}
			{routerConfig.plainRoutes
				?.filter(
					(route: any) =>
						!route.condition ||
						route.condition(userData, consultingTypes)
				)
				.flatMap((route: any) =>
					toV7Paths(route).map((path) => (
						<Route
							key={`plain-${path}`}
							path={path}
							element={<route.component />}
						/>
					))
				)}

			{/* Authenticated app shell (layout route): chrome + <Outlet/>. */}
			<Route
				element={
					<>
						<Walkthrough />
						<TourLauncherFab />
						<E2EEProvider>
							<div
								className={`app__wrapper ${
									useEmbeddedNotificationsLayout
										? 'app__wrapper--embeddedNotifications'
										: ''
								}`}
							>
								<NavigationBar
									routerConfig={routerConfig}
									onLogout={logout}
									displayEntry={
										personalDisplayAvailable &&
										!useEmbeddedNotificationsLayout ? (
											<PersonalDisplayEntry />
										) : undefined
									}
								/>
								<SectionFavicon
									navigation={routerConfig.navigation}
								/>
								<section className="contentWrapper">
									<Header />
									<div className="contentWrapper__content">
										<PracticeSurface>
											<Outlet />
										</PracticeSurface>
									</div>
									{!useEmbeddedNotificationsLayout && (
										<footer className="appLegalFooter">
											<PlatformLegalLinks />
										</footer>
									)}
								</section>
								{/* Privacy / data-protection overlay: askers only
								    (incl. anonymous), not consultants */}
								{hasUserAuthority(
									AUTHORITIES.ASKER_DEFAULT,
									userData
								) && <TermsAndConditions />}
								{hasUserAuthority(
									AUTHORITIES.CONSULTANT_DEFAULT,
									userData
								) && (
									<>
										<AbsenceHandler />
										{userData?.userId && (
											<SupervisorReturns
												key={userData.userId}
												userId={userData.userId}
											/>
										)}
									</>
								)}
								{hasUserAuthority(
									AUTHORITIES.CONSULTANT_DEFAULT,
									userData
								) && <ReleaseNote />}
								{/* Counsellor deadline or asker recommendation (ADR-047); it gates itself. */}
								<TwoFactorNag />
							</div>
						</E2EEProvider>
					</>
				}
			>
				<Route
					path="sessions/*"
					element={<SessionsZone routerConfig={routerConfig} />}
				/>

				{routerConfig.profileRoutes
					?.filter(
						(route: any) =>
							!route.condition ||
							route.condition(userData, consultingTypes)
					)
					.flatMap((route: any) =>
						toV7Paths(route).map((path) => (
							<Route
								key={`profile-${path}`}
								path={rel(path)}
								element={
									<div className="contentWrapper__profile">
										<route.component
											type={route.type || null}
										/>
									</div>
								}
							/>
						))
					)}

				{routerConfig.appointmentRoutes?.flatMap((route: any) =>
					toV7Paths(route).map((path) => (
						<Route
							key={`booking-${path}`}
							path={rel(path)}
							element={
								<div className="contentWrapper__calendar">
									<Suspense fallback={<Loading />}>
										<route.component
											type={route.type || null}
										/>
									</Suspense>
								</div>
							}
						/>
					))
				)}

				{routerConfig.toolsRoutes?.flatMap((route: any) =>
					toV7Paths(route).map((path) => (
						<Route
							key={`tools-${path}`}
							path={rel(path)}
							element={
								<div className="contentWrapper__tools">
									<route.component
										type={route.type || null}
									/>
								</div>
							}
						/>
					))
				)}

				<Route
					path="addons/:addonName/:appId"
					element={
						<div className="contentWrapper__addon">
							<AddonPage />
						</div>
					}
				/>

				{/* Temporary route for 404 page testing */}
				<Route path="404" element={<NotFound />} />

				{/* Catch-all → default session view for the user's role. */}
				<Route
					path="*"
					element={<Navigate to={defaultSessionsPath} replace />}
				/>
			</Route>
		</Routes>
	);
};
