import { MY_LINKS_SETTINGS_PATH } from '../directLinks/useDirectLinksAllowed';

import { AVATAR_SIZES } from '../pseudonym/avatarSizes';
import * as React from 'react';
import { useState, useRef, useContext, useEffect } from 'react';
import { logoutAndForgetDevice } from '../logout/logout';
import {
	AUTHORITIES,
	ConsultingTypesContext,
	hasUserAuthority,
	UserDataContext,
	useTenant,
	LocaleContext
} from '../../globalState';
import { ReactComponent as LogoutIcon } from '../../resources/img/icons/out.svg';
import { ReactComponent as BackIcon } from '../../resources/img/icons/arrow-left.svg';
import { Text } from '../text/Text';
import { UserAvatar } from '../message/UserAvatar';
import { personAvatarChoiceOf } from '../../utils/avatarChoice';
import { useOwnAvatarUserId } from '../../hooks/useOwnAvatarUserId';
import './profile.styles';
import profileRoutes from './profile.routes';
import {
	Link,
	NavLink,
	Navigate,
	Route,
	Routes,
	useLocation,
	useNavigate,
	generatePath
} from 'react-router-dom';
import { Box } from '../box/Box';
import { ProfileCardList } from './ProfileCardList';
import { usePersonalDisplay } from '../../features/personal-display/PersonalDisplayProvider';
import { useResponsive } from '../../hooks/useResponsive';
import {
	isLinkMenuComponent,
	isLinkMenuGroup,
	isLinkMenuItem,
	LinkMenu,
	LinkMenuComponentType,
	LinkMenuGroupType,
	LinkMenuItemType
} from '../mobile/linkMenu/LinkMenu';
import {
	solveTabConditions,
	isTabGroup,
	solveCondition,
	solveGroupConditions,
	COLUMN_LEFT,
	SingleComponentType,
	TabGroups,
	TabType
} from '../../utils/tabsHelper';
import { useTranslation } from 'react-i18next';
import { LegalLinksContext } from '../../globalState/provider/LegalLinksProvider';
import { useAppConfig } from '../../hooks/useAppConfig';
import useIsFirstVisit from '../../utils/useIsFirstVisit';
import LegalLinks from '../legalLinks/LegalLinks';
import { useBuildIdentityOwner } from '../app/BuildIdentity';
import {
	getBuildCommit,
	getPlatformVersion
} from '../../resources/scripts/runtimeConfig';

/** "Meine Termine", where the direct links are listed. */
const MY_DATES_PATH = '/booking/events';

export const Profile = () => {
	const settings = useAppConfig();
	const tenant = useTenant();
	const { t: translate } = useTranslation();
	const location = useLocation();
	const { fromL } = useResponsive();
	const isFirstVisit = useIsFirstVisit();
	const identityOwner = useBuildIdentityOwner();
	const showBuildIdentity = Boolean(getPlatformVersion() || getBuildCommit());

	const legalLinks = useContext(LegalLinksContext);
	const { userData } = useContext(UserDataContext);
	const { available: personalDisplayAvailable } = usePersonalDisplay();
	// #1193 Job 4: the profile shows the same animal other participants see in
	// the chat, which is derived from the Matrix user id when the client is up.
	const ownAvatarUserId = useOwnAvatarUserId();
	const { consultingTypes } = useContext(ConsultingTypesContext);
	// #2597 *4 (Frank, 2026-11-30): "Meine Direkteinladungen" left the
	// profile; a bookmark of the old tab lands in "Meine Termine".
	const navigate = useNavigate();
	const oldLinksTab = location.pathname.startsWith(MY_LINKS_SETTINGS_PATH);
	useEffect(() => {
		if (oldLinksTab) navigate(MY_DATES_PATH, { replace: true });
	}, [oldLinksTab, navigate]);

	const visibleElements = (
		elements: (TabGroups | SingleComponentType | null)[] = []
	): SingleComponentType[] =>
		elements
			.reduce(
				(acc: SingleComponentType[], element) =>
					element
						? acc.concat(
								isTabGroup(element) ? element.elements : element
							)
						: acc,
				[]
			)
			.filter((element) =>
				solveCondition(
					element.condition,
					userData,
					consultingTypes ?? []
				)
			);

	const [mobileMenu, setMobileMenu] = useState<
		(LinkMenuGroupType | LinkMenuItemType | LinkMenuComponentType)[]
	>([]);

	const scrollContainer = useRef<HTMLDivElement>(null);
	const ref_tabs = useRef<any>([]);

	const { selectableLocales } = useContext(LocaleContext);

	useEffect(() => {
		// Navigation is hidden and header shown on small screens if there is no enquiry yet. Should be as usual on profile routes
		document
			.querySelector('.navigation__wrapper')
			?.classList.remove('navigation__wrapper--mobileHidden');
		document.querySelector('.header')?.classList.remove('header--mobile');
	}, []);

	useEffect(() => {
		const container = scrollContainer.current;
		container?.scrollTo(0, 0);
		// On desktop the first child is the scrolling region.
		container?.firstElementChild?.scrollTo(0, 0);
	}, [location]);

	useEffect(() => {
		setMobileMenu(
			profileRoutes(
				settings,
				tenant,
				selectableLocales,
				isFirstVisit,
				personalDisplayAvailable
			)
				.filter((tab) =>
					solveTabConditions(tab, userData, consultingTypes ?? [])
				)
				.map(
					(tab): LinkMenuGroupType => ({
						title: translate(tab.title),
						items: tab.elements
							.filter((element) =>
								isTabGroup(element)
									? solveGroupConditions(
											element,
											userData,
											consultingTypes ?? []
										)
									: solveCondition(
											element.condition,
											userData,
											consultingTypes ?? []
										)
							)
							.map((element) =>
								isTabGroup(element)
									? {
											title: translate(element.title),
											url: (element as unknown as TabType)
												.externalLink
												? element.url
												: `/profile${tab.url}${element.url}`,
											showBadge: (
												element as unknown as TabType
											)?.notificationBubble,
											externalLink: element.externalLink
										}
									: {
											component: <element.component />,
											// Position in the unfiltered tab keeps the key stable
											// when conditions hide other entries (#2518).
											key: `${tab.url}-${tab.elements.indexOf(element)}`
										}
							)
					})
				)
		);
	}, [
		consultingTypes,
		translate,
		settings,
		userData,
		selectableLocales,
		tenant,
		isFirstVisit,
		personalDisplayAvailable
	]);

	const [subpage, setSubpage] = useState(undefined);
	useEffect(() => {
		setSubpage(
			mobileMenu
				.reduce(
					(acc, curr) =>
						isLinkMenuComponent(curr)
							? acc
							: acc.concat(
									isLinkMenuGroup(curr)
										? curr.items
												.map((c) =>
													isLinkMenuItem(c)
														? {
																title: c.title,
																url: c.url
															}
														: null
												)
												.filter(Boolean)
										: { title: curr.title, url: curr.url }
								),
					[]
				)
				.find(({ url }) => url === location.pathname)
		);
	}, [mobileMenu, location.pathname]);

	const handleLogout = () => {
		logoutAndForgetDevice();
	};

	const isConsultant = hasUserAuthority(
		AUTHORITIES.CONSULTANT_DEFAULT,
		userData
	);

	let headline = userData.userName;

	if (isConsultant) {
		// 'firstName lastName' before displayName
		if (userData.firstName || userData.lastName)
			headline = `${userData.firstName} ${userData.lastName}`;
		else if (userData.displayName) headline = userData.displayName;
	}

	const handleKeyDownTabs = (e, index) => {
		if (e.key === 'Enter' || e.key === ' ') {
			ref_tabs.current[index].click();
		}
		if (e.key === 'ArrowLeft') {
			if (index === 0) {
				ref_tabs.current[ref_tabs.current.length - 1].focus();
				ref_tabs.current[ref_tabs.current.length - 1].setAttribute(
					'tabindex',
					'0'
				);
				ref_tabs.current[0].setAttribute('tabindex', '-1');
			} else {
				ref_tabs.current[index - 1].focus();
				ref_tabs.current[index - 1].setAttribute('tabindex', '0');
				ref_tabs.current[index].setAttribute('tabindex', '-1');
			}
		}
		if (e.key === 'ArrowRight') {
			if (index === ref_tabs.current.length - 1) {
				ref_tabs.current[0].focus();
				ref_tabs.current[0].setAttribute('tabindex', '0');
				ref_tabs.current[ref_tabs.current.length - 1].setAttribute(
					'tabindex',
					'-1'
				);
			} else {
				ref_tabs.current[index + 1].focus();
				ref_tabs.current[index + 1].setAttribute('tabindex', '0');
				ref_tabs.current[index].setAttribute('tabindex', '-1');
			}
		}
	};

	return (
		<div className="profile__wrapper" data-tour-target="profile-overview">
			<div className="profile__header">
				<div className="profile__header__wrapper flex flex--jc-sb flex-l--fd-column flex-xl--fd-row">
					<div
						className={`profile__header__name flex flex--ai-c ${
							// #2668: on a phone the sides only hold the back
							// arrow, so the page title gets the rest of the row.
							fromL
								? 'flex__col--25p'
								: subpage
									? 'profile__header__side'
									: ''
						}`}
					>
						{fromL || !subpage ? (
							<>
								<div className="profile__icon profile__icon--avatar flex__col--no-grow">
									<UserAvatar
										username={userData.userName}
										displayName={
											userData.displayName ||
											userData.userName
										}
										firstName={userData.firstName}
										lastName={userData.lastName}
										avatarDisplayName={
											userData.displayName ||
											(isConsultant
												? ''
												: userData.userName)
										}
										userId={ownAvatarUserId}
										// Saved choices and the stable default share
										// the same renderer as recipient views.
										size={AVATAR_SIZES.profile}
										choice={personAvatarChoiceOf(
											userData,
											isConsultant
										)}
									/>
								</div>
								<h3 className="text--nowrap text--ellipsis">
									{headline}
								</h3>
							</>
						) : (
							<Link to={`/profile`}>
								<BackIcon
									title={translate('app.back')}
									aria-label={translate('app.back')}
								/>
							</Link>
						)}
					</div>
					<div
						className="profile__nav flex flex__col--grow flex__col--shrink flex--jc-c flex--ai-s flex-l__col--50p"
						// On phones this row only holds the page title (#1338).
						role={fromL ? 'tablist' : undefined}
					>
						{fromL
							? profileRoutes(
									settings,
									tenant,
									selectableLocales,
									isFirstVisit,
									personalDisplayAvailable
								)
									.filter((tab) =>
										solveTabConditions(
											tab,
											userData,
											consultingTypes ?? []
										)
									)
									.map((tab, index) => (
										<div
											key={tab.url}
											className="text--nowrap flex__col--no-grow profile__nav__item"
										>
											<NavLink
												to={generatePath(
													`/profile${tab.url}`
												)}
												className={({ isActive }) =>
													isActive ? 'active' : ''
												}
												role="tab"
												tabIndex={index === 0 ? 0 : -1}
												ref={(el) => {
													ref_tabs.current[index] =
														el;
												}}
												onKeyDown={(e) =>
													handleKeyDownTabs(e, index)
												}
											>
												{translate(tab.title)}
												{tab.notificationBubble && (
													<span className="profile__nav__item__badge" />
												)}
											</NavLink>
										</div>
									))
							: subpage && (
									<div className="title profile__subpageTitle text--bold text--center">
										{subpage?.title}
									</div>
								)}
					</div>
					<div
						className={`profile__header__actions flex flex--ai-c flex--jc-fe ${
							subpage
								? fromL
									? 'flex__col--25p'
									: 'profile__header__side'
								: ''
						}`}
					>
						{!fromL && !subpage && (
							<div
								onClick={handleLogout}
								className="profile__header__logout flex__col--no-grow"
							>
								<LogoutIcon
									title={translate('app.logout')}
									aria-label={translate('app.logout')}
								/>
							</div>
						)}
					</div>
				</div>
			</div>
			<div className="profile__innerWrapper" ref={scrollContainer}>
				<div>
					<Routes>
						{fromL
							? // Render tabs for desktop
								profileRoutes(
									settings,
									tenant,
									selectableLocales,
									isFirstVisit,
									personalDisplayAvailable
								)
									.filter((tab) =>
										solveTabConditions(
											tab,
											userData,
											consultingTypes ?? []
										)
									)
									.map((tab) => (
										<Route
											path={`${tab.url.replace(/^\//, '')}/*`}
											key={`/profile${tab.url}`}
											element={
												<div className="profile__content">
													{tab.layout === 'cards' ? (
														<ProfileCardList
															elements={visibleElements(
																tab.elements
															)}
														/>
													) : (
														visibleElements(
															tab.elements
														)
															.sort(
																(a, b) =>
																	(a?.order ||
																		99) -
																	(b?.order ||
																		99)
															)
															.map(
																(
																	element,
																	i
																) => (
																	<ProfileItem
																		key={i}
																		element={
																			element
																		}
																		index={
																			i
																		}
																	/>
																)
															)
													)}
												</div>
											}
										/>
									))
							: // Render submenu for mobile (one route per tab base)
								profileRoutes(
									settings,
									tenant,
									selectableLocales,
									isFirstVisit,
									personalDisplayAvailable
								)
									.filter((tab) =>
										solveTabConditions(
											tab,
											userData,
											consultingTypes ?? []
										)
									)
									.map((tab) => (
										<Route
											path={tab.url.replace(/^\//, '')}
											key={`menu/profile${tab.url}`}
											element={
												<div className="profile__content">
													<LinkMenu
														items={mobileMenu}
													/>
												</div>
											}
										/>
									))}

						{!fromL &&
							// Render groups as routes for mobile
							profileRoutes(
								settings,
								tenant,
								selectableLocales,
								isFirstVisit,
								personalDisplayAvailable
							)
								.filter((tab) =>
									solveTabConditions(
										tab,
										userData,
										consultingTypes ?? []
									)
								)
								.map((tab) => {
									return tab.elements
										.filter((element) =>
											solveGroupConditions(
												element,
												userData,
												consultingTypes ?? []
											)
										)
										.map((element) =>
											isTabGroup(element) ? (
												<Route
													path={`${tab.url.replace(
														/^\//,
														''
													)}${element.url}`}
													key={`/profile${tab.url}${element.url}`}
													element={
														<div className="profile__content">
															{tab.layout ===
															'cards' ? (
																<ProfileCardList
																	elements={visibleElements(
																		element.elements
																	)}
																/>
															) : (
																<ProfileGroup
																	group={
																		element
																	}
																	key={`/profile${tab.url}${element.url}`}
																/>
															)}
														</div>
													}
												/>
											) : (
												<Route
													path={tab.url.replace(
														/^\//,
														''
													)}
													key={`/profile${tab.url}`}
													element={
														<element.component />
													}
												/>
											)
										);
								})}

						<Route
							path="*"
							element={
								<Navigate
									to={`/profile${
										profileRoutes(
											settings,
											tenant,
											selectableLocales,
											isFirstVisit,
											personalDisplayAvailable
										)[0].url
									}`}
									replace
								/>
							}
						/>
					</Routes>
				</div>
				<div className="profile__footer">
					{/*
					 * Footer legal links are platform-level only per #1213. The
					 * agency-level Impressum + Datenschutz live on the agency
					 * card (via DepartmentLegalSection); the footer must not
					 * repeat them, because on a screen that shows several
					 * agencies at once there is no single carrier the footer
					 * could speak for. Dropping the `aid` param resolves each
					 * URL without an agency filter, so the operator's
					 * platform-level document is returned.
					 */}
					<LegalLinks
						legalLinks={legalLinks}
						delimiter={
							<Text
								type="infoSmall"
								className="profile__footer__separator"
								text=" | "
							/>
						}
					>
						{(label, url) => (
							<a href={url} target="_blank" rel="noreferrer">
								<Text
									className="profile__footer__item"
									type="infoSmall"
									text={label}
								/>
							</a>
						)}
					</LegalLinks>
					{identityOwner && showBuildIdentity && (
						<div
							className="profile__footer__identity"
							ref={identityOwner.setStageTarget}
						/>
					)}
				</div>
			</div>
		</div>
	);
};

const ProfileItem = ({
	element
}: {
	element: SingleComponentType;
	index: number;
}) => (
	<div
		className={`profile__item ${
			element.fullWidth
				? 'full'
				: element.column === COLUMN_LEFT
					? 'left'
					: 'right'
		}`}
	>
		{element.boxed === false ? (
			<element.component />
		) : (
			<Box>
				<element.component />
			</Box>
		)}
	</div>
);

const ProfileGroup = ({ group }: { group: TabGroups }) => {
	const { userData } = useContext(UserDataContext);
	const { consultingTypes } = useContext(ConsultingTypesContext);

	return (
		<>
			{group.elements
				.filter((element) =>
					solveCondition(
						element.condition,
						userData,
						consultingTypes ?? []
					)
				)
				.sort((a, b) => (a?.order || 99) - (b?.order || 99))
				.map((element, i) => (
					<ProfileItem key={i} element={element} index={i} />
				))}
		</>
	);
};
