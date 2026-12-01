// @vitest-environment oriso-jsdom
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { SessionListItemMenu } from './SessionListItemMenu';
import { ChatroomSettingsMenuVisibility } from './chatroomSettingsMenu';

afterEach(cleanup);

// SVG icons that fight JSDOM
vi.mock('../../resources/img/icons', () => ({
	MenuVerticalIcon: () => <span data-testid="menu-vertical-icon" />
}));
vi.mock('../../resources/img/icons/inbox.svg', () => ({
	ReactComponent: () => <span data-testid="archive-icon" />
}));
vi.mock('../../resources/img/icons/trash.svg', () => ({
	ReactComponent: () => <span data-testid="trash-icon" />
}));
vi.mock('../../resources/img/icons/i.svg', () => ({
	ReactComponent: () => <span data-testid="help-icon" />
}));
vi.mock('../../resources/img/icons/gear.svg', () => ({
	ReactComponent: () => <span data-testid="edit-group-chat-icon" />
}));
vi.mock('../../resources/img/icons/out.svg', () => ({
	ReactComponent: () => <span data-testid="leave-icon" />
}));
vi.mock('../legalLinks/LegalLinkMenuIcon', () => ({
	LegalLinkMenuIcon: () => <span data-testid="legal-link-icon" />
}));
vi.mock('../legalLinks/LegalLinks', () => ({
	default: ({
		children,
		filter,
		legalLinks
	}: {
		children: (
			label: string,
			url: string,
			rawLabel: string
		) => React.ReactNode;
		filter?: (link: any) => boolean;
		legalLinks: any[];
	}) => {
		const links = (legalLinks || []).filter(filter || (() => true));
		return (
			<>
				{links.map((link: any) => (
					<span key={link.label}>
						{children?.(link.label, link.getUrl({}), link.label)}
					</span>
				))}
			</>
		);
	}
}));

const noop = vi.fn();
const VISIBILITY_ALL_HIDDEN: ChatroomSettingsMenuVisibility = {
	showChatSettings: false,
	showArchive: false,
	showDearchive: false,
	showRequestHelp: false,
	showLeaveGroup: false,
	showGroupInfo: false,
	showStopGroup: false
};

const menuIconRef = { current: null } as React.RefObject<HTMLButtonElement>;
const dropdownRef = { current: null } as React.RefObject<HTMLDivElement>;

interface RenderProps {
	flyoutOpen?: boolean;
	isAsker?: boolean;
	visibility?: ChatroomSettingsMenuVisibility;
	onChatSettings?: () => void;
	onArchive?: () => void;
	onLeaveGroup?: () => void;
	onGroupInfo?: () => void;
	onStopGroup?: () => void;
	legalLinks?: any[];
}

const renderMenu = ({
	flyoutOpen = false,
	isAsker = false,
	visibility = VISIBILITY_ALL_HIDDEN,
	onChatSettings = noop,
	onArchive = noop,
	onLeaveGroup = noop,
	onGroupInfo = noop,
	onStopGroup = noop,
	legalLinks = []
}: RenderProps = {}) =>
	render(
		<MemoryRouter>
			<SessionListItemMenu
				flyoutOpen={flyoutOpen}
				onClose={noop}
				menuIconRef={menuIconRef}
				dropdownRef={dropdownRef}
				dropdownId="test-menu"
				dropdownLabel="Chat options"
				translate={((key: string) => key) as never}
				onMenuClick={noop}
				onMenuKeyDown={noop}
				onDropdownKeyDown={noop}
				isAsker={isAsker}
				visibility={visibility}
				onChatSettings={onChatSettings}
				onArchive={onArchive}
				onDearchive={noop}
				onRequestHelp={noop}
				onLeaveGroup={onLeaveGroup}
				onGroupInfo={onGroupInfo}
				onStopGroup={onStopGroup}
				legalLinks={legalLinks}
				agencyId={undefined}
				onLegalLinkClick={noop}
			/>
		</MemoryRouter>
	);

describe('SessionListItemMenu', () => {
	describe('trigger button', () => {
		it('renders with aria-haspopup="dialog"', () => {
			renderMenu();
			const btn = screen.getByRole('button', { name: 'Chat options' });
			expect(btn.getAttribute('aria-haspopup')).toBe('dialog');
		});

		it('reflects flyoutOpen=false in aria-expanded', () => {
			renderMenu({ flyoutOpen: false });
			const btn = screen.getByRole('button', { name: 'Chat options' });
			expect(btn.getAttribute('aria-expanded')).toBe('false');
		});

		it('reflects flyoutOpen=true in aria-expanded', () => {
			renderMenu({ flyoutOpen: true });
			const btn = screen.getByRole('button', { name: 'Chat options' });
			expect(btn.getAttribute('aria-expanded')).toBe('true');
		});

		it('does not render the dropdown when flyoutOpen is false', () => {
			renderMenu({ flyoutOpen: false });
			expect(screen.queryByRole('dialog')).toBeNull();
		});

		it('renders the dropdown in document.body via portal when flyoutOpen is true', () => {
			renderMenu({ flyoutOpen: true });
			const dialog = screen.getByRole('dialog', { name: 'Chat options' });
			expect(dialog.parentElement).toBe(document.body);
		});
	});

	describe('showChatSettings flag', () => {
		it('renders the Chat settings option when showChatSettings is true', () => {
			renderMenu({
				flyoutOpen: true,
				visibility: { ...VISIBILITY_ALL_HIDDEN, showChatSettings: true }
			});
			expect(
				document.querySelector(
					'[data-cy="session-list-menu-chat-settings"]'
				)
			).not.toBeNull();
		});

		it('calls onChatSettings exactly once when the option is clicked', () => {
			const handler = vi.fn();
			renderMenu({
				flyoutOpen: true,
				visibility: {
					...VISIBILITY_ALL_HIDDEN,
					showChatSettings: true
				},
				onChatSettings: handler
			});
			const btn = document.querySelector(
				'[data-cy="session-list-menu-chat-settings"]'
			) as HTMLElement;
			expect(btn).not.toBeNull();
			fireEvent.click(btn);
			expect(handler).toHaveBeenCalledTimes(1);
		});

		it('does not render Chat settings when showChatSettings is false but showArchive is true', () => {
			renderMenu({
				flyoutOpen: true,
				visibility: {
					...VISIBILITY_ALL_HIDDEN,
					showChatSettings: false,
					showArchive: true
				}
			});
			expect(
				document.querySelector(
					'[data-cy="session-list-menu-chat-settings"]'
				)
			).toBeNull();
			expect(
				document.querySelector('[data-cy="session-list-menu-archive"]')
			).not.toBeNull();
		});
	});

	describe('asker branch', () => {
		it('renders legal link buttons instead of consultant actions when isAsker is true', () => {
			renderMenu({
				flyoutOpen: true,
				isAsker: true,
				legalLinks: [
					{
						label: 'login.legal.infoText.dataprotection',
						getUrl: () => 'https://example.com/privacy'
					},
					{
						label: 'login.legal.infoText.impressum',
						getUrl: () => 'https://example.com/imprint'
					}
				],
				visibility: { ...VISIBILITY_ALL_HIDDEN, showChatSettings: true }
			});

			// Chat settings option must not appear for asker
			expect(
				document.querySelector(
					'[data-cy="session-list-menu-chat-settings"]'
				)
			).toBeNull();

			// At least one legal link button should be present (chatFlyout.privacyPolicy key)
			expect(
				screen.queryAllByText('chatFlyout.privacyPolicy').length
			).toBeGreaterThanOrEqual(1);
		});
	});

	// #1923: askers had no way to leave a group from the list card.
	describe('leave group (asker)', () => {
		it('offers leave to the asker and calls onLeaveGroup once', () => {
			const onLeaveGroup = vi.fn();
			renderMenu({
				flyoutOpen: true,
				isAsker: true,
				onLeaveGroup,
				visibility: { ...VISIBILITY_ALL_HIDDEN, showLeaveGroup: true }
			});

			fireEvent.click(
				document.querySelector(
					'[data-cy="session-list-menu-leave-group"]'
				) as HTMLElement
			);

			expect(onLeaveGroup).toHaveBeenCalledTimes(1);
		});

		it('does not let the leave click reach the card, which would open the group', () => {
			const onCardClick = vi.fn();
			render(
				<div onClick={onCardClick}>
					<MemoryRouter>
						<SessionListItemMenu
							flyoutOpen
							onClose={noop}
							menuIconRef={menuIconRef}
							dropdownRef={dropdownRef}
							dropdownId="test-menu"
							dropdownLabel="Chat options"
							translate={((key: string) => key) as never}
							onMenuClick={noop}
							onMenuKeyDown={noop}
							onDropdownKeyDown={noop}
							isAsker
							visibility={{
								...VISIBILITY_ALL_HIDDEN,
								showLeaveGroup: true
							}}
							onChatSettings={noop}
							onArchive={noop}
							onDearchive={noop}
							onRequestHelp={noop}
							onLeaveGroup={noop}
							legalLinks={[]}
							agencyId={undefined}
							onLegalLinkClick={noop}
						/>
					</MemoryRouter>
				</div>
			);

			fireEvent.click(
				document.querySelector(
					'[data-cy="session-list-menu-leave-group"]'
				) as HTMLElement
			);

			expect(onCardClick).not.toHaveBeenCalled();
		});

		it('hides leave when showLeaveGroup is false', () => {
			renderMenu({ flyoutOpen: true, isAsker: true });

			expect(
				document.querySelector(
					'[data-cy="session-list-menu-leave-group"]'
				)
			).toBeNull();
		});
	});

	// P0 (1 Dec 2026): an Interna card had no menu; it now mirrors the header.
	describe('group entries (counsellor)', () => {
		const ALL_GROUP = {
			...VISIBILITY_ALL_HIDDEN,
			showGroupInfo: true,
			showLeaveGroup: true,
			showStopGroup: true
		};
		const entry = (cy: string) =>
			document.querySelector(`[data-cy="${cy}"]`) as HTMLElement | null;

		it('offers info, leave and stop to a counsellor, each calling its handler once', () => {
			const onGroupInfo = vi.fn();
			const onLeaveGroup = vi.fn();
			const onStopGroup = vi.fn();
			renderMenu({
				flyoutOpen: true,
				visibility: ALL_GROUP,
				onGroupInfo,
				onLeaveGroup,
				onStopGroup
			});

			fireEvent.click(entry('session-list-menu-group-info')!);
			fireEvent.click(entry('session-list-menu-leave-group')!);
			fireEvent.click(entry('session-list-menu-stop-group')!);

			expect(onGroupInfo).toHaveBeenCalledTimes(1);
			expect(onLeaveGroup).toHaveBeenCalledTimes(1);
			expect(onStopGroup).toHaveBeenCalledTimes(1);
		});

		it('uses the header wording', () => {
			renderMenu({ flyoutOpen: true, visibility: ALL_GROUP });

			expect(screen.getByText('chatFlyout.groupChatInfo')).toBeTruthy();
			expect(screen.getByText('chatFlyout.leaveGroupChat')).toBeTruthy();
			expect(screen.getByText('chatFlyout.stopGroupChat')).toBeTruthy();
		});

		it('shows none of them when hidden', () => {
			renderMenu({ flyoutOpen: true });

			expect(entry('session-list-menu-group-info')).toBeNull();
			expect(entry('session-list-menu-leave-group')).toBeNull();
			expect(entry('session-list-menu-stop-group')).toBeNull();
		});

		it('does not let a group entry click reach the card', () => {
			const onCardClick = vi.fn();
			render(
				<div onClick={onCardClick}>
					<MemoryRouter>
						<SessionListItemMenu
							flyoutOpen
							onClose={noop}
							menuIconRef={menuIconRef}
							dropdownRef={dropdownRef}
							dropdownId="test-menu"
							dropdownLabel="Chat options"
							translate={((key: string) => key) as never}
							onMenuClick={noop}
							onMenuKeyDown={noop}
							onDropdownKeyDown={noop}
							isAsker={false}
							visibility={ALL_GROUP}
							onChatSettings={noop}
							onArchive={noop}
							onDearchive={noop}
							onRequestHelp={noop}
							onLeaveGroup={noop}
							onGroupInfo={noop}
							onStopGroup={noop}
							legalLinks={[]}
							agencyId={undefined}
							onLegalLinkClick={noop}
						/>
					</MemoryRouter>
				</div>
			);

			fireEvent.click(entry('session-list-menu-stop-group')!);
			fireEvent.click(entry('session-list-menu-group-info')!);

			expect(onCardClick).not.toHaveBeenCalled();
		});
	});
});
