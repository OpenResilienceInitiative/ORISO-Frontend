/**
 * #2744: which routes sit in the phone bottom bar; everything else is under
 * "Mehr". Fewer, fixed items keep the bar compact and every label whole.
 *
 * - Counsellors: Anfragen, Gespräche, Termine. "Anzeige" moves into "Mehr";
 *   they set it once there.
 * - Advice seekers: their conversations only; "Anzeige" stays in the bar
 *   and the timeline ("Zeitstrahl") moves into "Mehr".
 */
export const CONSULTANT_MOBILE_BAR_PATHS = [
	'/sessions/consultant/sessionPreview',
	'/sessions/consultant/sessionView',
	'/booking/events'
] as const;

export const ASKER_MOBILE_BAR_PATHS = ['/sessions/user/view'] as const;

/** Never take a free counsellor slot: the timeline and the profile. */
const MORE_ONLY_PATHS = ['/notifications', '/profile'];

export const mobileBarItems = <T extends { to: string }>(
	items: T[],
	isConsultant: boolean
): T[] => {
	const paths: readonly string[] = isConsultant
		? CONSULTANT_MOBILE_BAR_PATHS
		: ASKER_MOBILE_BAR_PATHS;
	const chosen = paths.flatMap((path) => {
		const item = items.find((candidate) => candidate.to === path);
		return item ? [item] : [];
	});
	if (!isConsultant) return chosen;
	// A Träger without appointments frees a slot, e.g. for an add-on.
	const spare = items.filter(
		(item) => !chosen.includes(item) && !MORE_ONLY_PATHS.includes(item.to)
	);
	return [...chosen, ...spare].slice(0, CONSULTANT_MOBILE_BAR_PATHS.length);
};

/** Counsellors reach "Anzeige" in "Mehr"; advice seekers keep it in the bar. */
export const displayEntryInMobileBar = (isConsultant: boolean) => !isConsultant;

/** "Mehr" rows: one short line under the title, keyed by route. */
const MORE_SUBTITLE_KEYS = {
	'/sessions/consultant/sessionPreview': 'enquiries',
	'/sessions/consultant/sessionView': 'sessions',
	'/sessions/user/view': 'sessions',
	'/notifications': 'activity',
	'/booking/events': 'calendar',
	'/profile': 'profile',
	'/tools': 'tools'
} as const;

export const moreSubtitleKey = (to: string): string | undefined => {
	const key = Object.entries(MORE_SUBTITLE_KEYS).find(
		([path]) => path === to
	)?.[1];
	return key && `navigation.moreSheet.subtitle.${key}`;
};

export interface MoreAction {
	to: string;
	labelKey: string;
	count: number;
}

/**
 * #2744: the one thing waiting for the person, as the call to action at the
 * foot of "Mehr". Open enquiries first, then date proposals, then new
 * activity; nothing waiting, no button. A page the person is already on is
 * never offered: "Neue Aktivitäten ansehen" on the activity page led back to
 * the same page.
 */
export const smartMoreAction = ({
	isConsultant,
	openEnquiries,
	openProposals,
	newActivity,
	hasActivityPage = true,
	pathname
}: {
	isConsultant: boolean;
	openEnquiries: number;
	openProposals: number;
	newActivity: number;
	/** #2934: advice seekers have no activity page to be sent to. */
	hasActivityPage?: boolean;
	/** The current page; its own action is skipped. */
	pathname?: string;
}): MoreAction | null => {
	const waiting: MoreAction[] = [
		{
			to: '/sessions/consultant/sessionPreview',
			labelKey: 'navigation.moreSheet.cta.enquiries',
			count: isConsultant ? openEnquiries : 0
		},
		{
			to: '/booking/events',
			labelKey: 'navigation.moreSheet.cta.proposals',
			count: openProposals
		},
		{
			to: '/notifications',
			labelKey: 'navigation.moreSheet.cta.activity',
			count: hasActivityPage ? newActivity : 0
		}
	];
	const isHere = (to: string) =>
		!!pathname && (pathname === to || pathname.startsWith(`${to}/`));
	return (
		waiting.find((action) => action.count > 0 && !isHere(action.to)) ?? null
	);
};
