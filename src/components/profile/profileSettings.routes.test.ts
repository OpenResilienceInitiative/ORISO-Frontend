import { describe, expect, it, vi } from 'vite-plus/test';
import NotificationsOutlinedIcon from '@mui/icons-material/NotificationsOutlined';
import LanguageOutlinedIcon from '@mui/icons-material/LanguageOutlined';
import EventOutlinedIcon from '@mui/icons-material/EventOutlined';
import VideocamOutlinedIcon from '@mui/icons-material/VideocamOutlined';
import NotificationsActiveOutlinedIcon from '@mui/icons-material/NotificationsActiveOutlined';
import TuneOutlinedIcon from '@mui/icons-material/TuneOutlined';
import PushPinOutlinedIcon from '@mui/icons-material/PushPinOutlined';
import AnimationOutlinedIcon from '@mui/icons-material/AnimationOutlined';
import KeyboardOutlinedIcon from '@mui/icons-material/KeyboardOutlined';
import { SecurityPrivacySettings } from './SecurityPrivacySettings';
import { profileRoutesSettings } from './profileSettings.routes';
import { NotificationSettingsPanel } from './NotificationSettings';
import { EmailNotification } from './EmailNotifications';
import { NotificationsCard } from './NotificationsCard';
import type { AppConfigInterface } from '../../globalState/interfaces';
import {
	isTabGroup,
	SingleComponentType,
	solveCondition
} from '../../utils/tabsHelper';

vi.mock('./SecurityPrivacySettings', () => ({
	SecurityPrivacySettings: () => null
}));
vi.mock('../../features/personal-display/DisplayViaSidebarSetting', () => ({
	DisplayViaSidebarSetting: () => null
}));
vi.mock('../timelineSettings/TimelineSettings', () => ({
	TimelineSettings: () => null
}));

vi.mock('../../globalState', () => ({
	hasUserAuthority: () => true,
	AUTHORITIES: { CONSULTANT_DEFAULT: 'consultant', ASKER_DEFAULT: 'asker' }
}));
vi.mock('../passwordReset/PasswordReset', () => ({
	PasswordReset: () => null
}));
vi.mock('../twoFactorAuth/TwoFactorAuth', () => ({
	TwoFactorAuth: () => null
}));
vi.mock('./EncryptionSettings', () => ({
	EncryptionSettingsPanel: () => null
}));
vi.mock('./NotificationsCard', () => ({
	NotificationsCard: () => null
}));
vi.mock('./EmailNotifications', () => ({ EmailNotification: () => null }));
vi.mock('./NotificationSettings', () => ({
	NotificationSettingsPanel: () => null
}));
// Node env has no window; #1553 gates a panel on isSupported().
vi.mock('../../utils/notificationHelpers', async (importOriginal) => ({
	...(await importOriginal<object>()),
	isSupported: () => true
}));
vi.mock('./BrowserNotifications', () => ({
	BrowserNotification: () => null
}));
vi.mock('./CallDeviceSettings', () => ({ CallDeviceSettings: () => null }));
vi.mock('./DeleteAccount', () => ({ DeleteAccount: () => null }));
vi.mock('./Locale', () => ({ Locale: () => null }));
vi.mock(
	'../../features/keyboard-shortcuts/components/KeyboardShortcutsSettings',
	() => ({ KeyboardShortcutsSettings: () => null })
);

describe('Profile settings notification access', () => {
	it.each([true, false])(
		'shows the correct existing panel when modern notifications=%s',
		(enabled) => {
			const settings = {
				releaseToggles: { enableNewNotifications: enabled }
			} as AppConfigInterface;
			const group = profileRoutesSettings([], settings).find(
				(entry) => isTabGroup(entry) && entry.url === '/email'
			);
			if (!group || !isTabGroup(group))
				throw new Error(
					'Existing settings notification section missing'
				);
			const visible = group.elements.filter((entry) =>
				solveCondition(entry.condition, {} as never, [])
			);
			// Containment, not an exact list: other PRs add panels here (#1553).
			const shown = visible.map((entry) => entry.component);
			const modern = [EmailNotification, NotificationSettingsPanel];
			if (enabled) {
				expect(shown).toEqual(expect.arrayContaining(modern));
				expect(shown).not.toContain(NotificationsCard);
			} else {
				expect(shown).toContain(NotificationsCard);
				modern.forEach((panel) => expect(shown).not.toContain(panel));
			}
		}
	);
});

it('retains the security route as one masonry tile (#2558)', () => {
	const groups = profileRoutesSettings(['de'], {} as AppConfigInterface);
	const security = groups.find(
		(group) => isTabGroup(group) && group.url === '/sicherheit'
	);
	expect(isTabGroup(security) && security.elements).toEqual([
		{
			component: SecurityPrivacySettings,
			boxed: false,
			order: 1,
			// The profile tour points here (FE#2341).
			tourTarget: 'profile-security'
		}
	]);
	expect(groups.every(isTabGroup)).toBe(true);
});

describe('Settings without "Meine Direkteinladungen" (#2597 *4)', () => {
	it('has no direct-links tab any more; the links live in Meine Termine', () => {
		const groups = profileRoutesSettings([], {} as AppConfigInterface);
		expect(
			groups.some(
				(entry) =>
					isTabGroup(entry) &&
					(entry.url === '/meine-links' ||
						entry.title === 'profile.routes.settings.myLinks')
			)
		).toBe(false);
	});
});

describe('Settings for a temporary account (UserService#1662)', () => {
	const shownFor = (enabled: boolean, userData: object) => {
		const group = profileRoutesSettings([], {
			releaseToggles: { enableNewNotifications: enabled }
		} as AppConfigInterface).find(
			(entry) => isTabGroup(entry) && entry.url === '/email'
		);
		if (!group || !isTabGroup(group)) throw new Error('missing tab');
		return group.elements
			.filter((entry) =>
				solveCondition(entry.condition, userData as never, [])
			)
			.map((entry) => entry.component);
	};

	it.each([true, false])(
		'hides the e-mail and browser notification panels (modern=%s), and they come back after keeping',
		async (enabled) => {
			const { BrowserNotification } = await import(
				'./BrowserNotifications'
			);
			const temporary = shownFor(enabled, { temporaryAccount: true });
			expect(temporary).not.toContain(EmailNotification);
			expect(temporary).not.toContain(BrowserNotification);

			// This table's user holds every authority, so the legacy screen
			// shows the counsellor's combined card (#2558).
			const kept = shownFor(enabled, { temporaryAccount: false });
			expect(kept).toContain(
				enabled ? EmailNotification : NotificationsCard
			);
		}
	);
});

describe('Profile settings: camera, microphone and speaker (#2558 D1)', () => {
	const settings = {} as AppConfigInterface;
	const groups = profileRoutesSettings([], settings).filter(isTabGroup);
	const urls = groups.map((group) => group.url);

	it('is its own group after "Anzeige" and before the shortcuts', () => {
		const at = urls.indexOf('/geraete');
		expect(at).toBeGreaterThan(urls.indexOf('/anzeige'));
		expect(at).toBeLessThan(urls.indexOf('/tastatur'));
	});

	it('sorts after the display cards and before the shortcuts', () => {
		const order = (url: string) =>
			groups
				.find((group) => group.url === url)!
				.elements.map(
					(element) =>
						(element as SingleComponentType | null)?.order ?? 99
				);
		const own = order('/geraete')[0];
		expect(own).toBeGreaterThan(Math.max(...order('/anzeige')));
		expect(own).toBeLessThan(Math.min(...order('/tastatur')));
	});
});

describe('Settings → Anzeige (FE#1134)', () => {
	const shown = async (personalDisplayAvailable: boolean) => {
		const group = profileRoutesSettings(
			[],
			{} as AppConfigInterface,
			null,
			personalDisplayAvailable
		).find((entry) => isTabGroup(entry) && entry.url === '/anzeige');
		if (!group || !isTabGroup(group)) throw new Error('missing tab');
		return group.elements
			.filter((entry) => solveCondition(entry.condition, {} as never, []))
			.map((entry) => entry.component);
	};

	it('offers the display fields and "Anzeige in der Menüleiste" whenever display settings are available (both roles)', async () => {
		const { DisplayViaSidebarSetting } = await import(
			'../../features/personal-display/DisplayViaSidebarSetting'
		);
		const { PersonalDisplayProfile } = await import(
			'../../features/personal-display/PersonalDisplayEntry'
		);
		expect(await shown(true)).toEqual(
			expect.arrayContaining([
				PersonalDisplayProfile,
				DisplayViaSidebarSetting
			])
		);
		const hidden = await shown(false);
		expect(hidden).not.toContain(PersonalDisplayProfile);
		expect(hidden).not.toContain(DisplayViaSidebarSetting);
	});
});

describe('profile settings card icons (FE#1808)', () => {
	it('uses no MUI glyph where the catalog has a matching outline asset', () => {
		const icons = profileRoutesSettings(
			['de', 'en'],
			{} as never,
			null,
			true
		)
			.flatMap((entry) => (isTabGroup(entry) ? entry.elements : [entry]))
			.map((element) => element.icon);

		[
			NotificationsOutlinedIcon,
			LanguageOutlinedIcon,
			EventOutlinedIcon,
			VideocamOutlinedIcon
		].forEach((muiGlyph) => expect(icons).not.toContain(muiGlyph));
		// Design gaps: the catalog has no asset for these yet.
		[
			NotificationsActiveOutlinedIcon,
			TuneOutlinedIcon,
			PushPinOutlinedIcon,
			AnimationOutlinedIcon,
			KeyboardOutlinedIcon
		].forEach((muiGlyph) => expect(icons).toContain(muiGlyph));
	});
});
