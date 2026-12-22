import '../../polyfill';
import * as React from 'react';
import { ComponentType, useState, Suspense, useContext } from 'react';
import {
	BrowserRouter as Router,
	Routes,
	Route,
	Navigate
} from 'react-router-dom';
import { StageProps } from '../stage/stage';
import '../../resources/styles/styles';
import { ContextProvider } from '../../globalState/state';
import { WebsocketHandler } from './WebsocketHandler';
import ErrorBoundary from './ErrorBoundary';
import { LanguagesProvider } from '../../globalState/provider/LanguagesProvider';
import { TenantThemingLoader } from './TenantThemingLoader';
import { SystemLoginAppearance } from './SystemLoginAppearance';
import { LoginHandoverGate } from './LoginHandoverScreen';
import {
	AppConfigProvider,
	InformalProvider,
	LocaleProvider,
	NotificationsContext,
	TenantProvider
} from '../../globalState';
import {
	AppConfigInterface,
	LegalLinkInterface
} from '../../globalState/interfaces';
import { LegalLinksProvider } from '../../globalState/provider/LegalLinksProvider';
import { useAppConfig } from '../../hooks/useAppConfig';
import { DevToolbarWrapper } from '../devToolbar/DevToolbar';
import { PreConditions, preConditionsMet } from './PreConditions';
import { Loading } from './Loading';
import { GlobalComponentContext } from '../../globalState/provider/GlobalComponentContext';
import { UrlParamsProvider } from '../../globalState/provider/UrlParamsProvider';
import { Notifications } from '../notifications/Notifications';
import { CallProvider } from '../../globalState/provider/CallProvider';
import { MatrixClientProvider } from '../../globalState/context/MatrixClientContext';
import { LiveChatConversionPage } from '../liveChatConversion/LiveChatConversionPage';
import { LiveChatConversionExpired } from '../liveChatConversion/LiveChatConversionExpired';
import { FloatingCallWidget } from '../call/FloatingCallWidget';
import { DirectLinkKnockGate } from '../directLinkEntry/DirectLinkKnockGate';
import { GroupCallWidget } from '../call/GroupCallWidget';
import { WaitingGuestNoticeHost } from '../call/knockNotice/WaitingGuestNoticeHost';
import { legacyVideoAppointmentRoutes } from '../legacyVideoAppointment/LegacyVideoAppointmentRoutes';
import { lazyWithReload } from '../../utils/chunkLoadRecovery';
import { loadAuthenticatedApp, loadVideoCall } from './appChunks';
import { isPostRegistrationLoad } from '../registration/postRegistrationLoad';

const Login = lazyWithReload(() =>
	import('../login/Login').then((m) => ({ default: m.Login }))
);
const AuthenticatedApp = lazyWithReload(loadAuthenticatedApp);
const InviteLink = lazyWithReload(() =>
	import('../invite/InviteLink').then((m) => ({
		default: m.InviteLink
	}))
);
const DpaSign = lazyWithReload(() =>
	import('../dpaSign/DpaSign').then((m) => ({
		default: m.DpaSign
	}))
);
const RequestPasswordReset = lazyWithReload(() =>
	import('../passwordResetRequest/RequestPasswordReset').then((m) => ({
		default: m.RequestPasswordReset
	}))
);
const SetNewPassword = lazyWithReload(() =>
	import('../passwordResetRequest/SetNewPassword').then((m) => ({
		default: m.SetNewPassword
	}))
);
const AccountInviteAcceptance = lazyWithReload(() =>
	import('../accountInvite/AccountInviteAcceptance').then((m) => ({
		default: m.AccountInviteAcceptance
	}))
);

const VideoCall = lazyWithReload(loadVideoCall);

type TExtraRoute = {
	route: { path: string | string[] };
	component: ComponentType;
};

export interface AppProps {
	stageComponent: ComponentType<StageProps>;
	legalLinks?: Array<LegalLinkInterface>;
	extraRoutes?: TExtraRoute[];
	spokenLanguages?: string[];
	fixedLanguages?: string[];
	config: AppConfigInterface;
}

export const App = ({
	stageComponent,
	legalLinks,
	extraRoutes = [],
	spokenLanguages = null,
	fixedLanguages = ['de'],
	config
}: AppProps) => {
	// The login is possible both at the root URL as well as with an
	// optional resort name. Since resort names are dynamic, we have
	// to find out if the provided path is a resort name. If not, we
	// use the authenticated app as a catch-all fallback.

	return (
		<ErrorBoundary>
			<AppConfigProvider config={config}>
				<TenantProvider>
					<InformalProvider>
						<LocaleProvider>
							<LanguagesProvider
								fixed={fixedLanguages}
								spoken={spokenLanguages}
							>
								<LegalLinksProvider legalLinks={legalLinks}>
									<GlobalComponentContext.Provider
										value={{ Stage: stageComponent }}
									>
										<RouterWrapper
											extraRoutes={extraRoutes}
										/>
									</GlobalComponentContext.Provider>
								</LegalLinksProvider>
							</LanguagesProvider>
						</LocaleProvider>
					</InformalProvider>
				</TenantProvider>
				<DevToolbarWrapper />
			</AppConfigProvider>
		</ErrorBoundary>
	);
};

interface RouterWrapperProps {
	extraRoutes?: TExtraRoute[];
}

const RouterWrapper = ({ extraRoutes }: RouterWrapperProps) => {
	const settings = useAppConfig();

	const [startWebsocket, setStartWebsocket] = useState<boolean>(false);
	const [failedPreCondition, setFailedPreCondition] =
		useState(preConditionsMet());

	if (failedPreCondition) {
		return <PreConditions onPreConditionsMet={setFailedPreCondition} />;
	}

	return (
		<Router>
			<SystemLoginAppearance />
			{/* v7: providers move above <Routes> (they use no routing hooks);
			    the old pathless catch-all <Route> wrapper is gone. */}
			<ContextProvider>
				<CallProvider>
					<MatrixClientProvider>
						<TenantThemingLoader />
						<LoginHandoverGate />
						{startWebsocket && <WebsocketHandler />}
						{/* After registering, the app's first frame is the waiting
						    room the registration showed: no loader before it. */}
						<Suspense
							fallback={
								isPostRegistrationLoad() ? null : <Loading />
							}
						>
							<Routes>
								{settings.urls.landingpage !== '/' && (
									<Route
										path="/"
										element={
											<Navigate
												to={settings.urls.landingpage}
												replace
											/>
										}
									/>
								)}

								{/* Injected routes (registration, legal pages,
								    theme demo); array paths → one <Route> each. */}
								{extraRoutes.flatMap(
									({ route, component: Component }) =>
										(Array.isArray(route.path)
											? route.path
											: [route.path]
										).map((path) => (
											<Route
												key={path}
												path={path}
												element={<Component />}
											/>
										))
								)}

								<Route
									path="/invite/:token"
									element={<InviteLink />}
								/>
								<Route
									path="/invite/:token/:topicSlug"
									element={<InviteLink />}
								/>
								<Route
									path="/dpa-sign/:token"
									element={<DpaSign />}
								/>
								<Route
									path="/login"
									element={
										<UrlParamsProvider>
											<Login />
										</UrlParamsProvider>
									}
								/>
								<Route
									path="/password-reset"
									element={
										<UrlParamsProvider>
											<RequestPasswordReset />
										</UrlParamsProvider>
									}
								/>
								<Route
									path="/password-reset/confirm"
									element={
										<UrlParamsProvider>
											<SetNewPassword />
										</UrlParamsProvider>
									}
								/>
								<Route
									path="/account-invite/:token"
									element={<AccountInviteAcceptance />}
								/>
								{legacyVideoAppointmentRoutes.map(
									({ path, element }) => (
										<Route
											key={path}
											path={path}
											element={element}
										/>
									)
								)}
								<Route
									path={settings.urls.videoCall}
									element={<VideoCall />}
								/>

								<Route
									path="/live-chat/conversion-expired"
									element={<LiveChatConversionExpired />}
								/>
								<Route
									path="/live-chat/convert"
									element={
										<AuthenticatedApp
											content={<LiveChatConversionPage />}
											loginPath="/live-chat/conversion-expired"
											onAppReady={() =>
												setStartWebsocket(true)
											}
											onLogout={() =>
												setStartWebsocket(false)
											}
										/>
									}
								/>

								{/* Catch-all: the authenticated app owns its own
								    routing and redirects to /login when signed out. */}
								<Route
									path="*"
									element={
										<AuthenticatedApp
											onAppReady={() =>
												setStartWebsocket(true)
											}
											onLogout={() =>
												setStartWebsocket(false)
											}
										/>
									}
								/>
							</Routes>
							<NotificationsContainer />
							<FloatingCallWidget />
							<GroupCallWidget />
							{/* #1795 / FE#1893: the knock of a call direct link. */}
							<DirectLinkKnockGate />
							{/* Somebody waits and no call runs yet: let them in from anywhere. */}
							<WaitingGuestNoticeHost />
						</Suspense>
					</MatrixClientProvider>
				</CallProvider>
			</ContextProvider>
		</Router>
	);
};

const NotificationsContainer = () => {
	const { notifications } = useContext(NotificationsContext);
	return (
		notifications.length > 0 && (
			<Notifications notifications={notifications} />
		)
	);
};
