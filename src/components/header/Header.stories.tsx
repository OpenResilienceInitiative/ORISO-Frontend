import * as React from 'react';
import type { Decorator, Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { Provider as JotaiProvider, createStore } from 'jotai';
import { Header } from './Header';
import { TenantContext } from '../../globalState/provider/TenantProvider';
import type { TenantDataInterface } from '../../globalState/interfaces';
import { agencyLogoAtom } from '../../store/agencyLogoAtom';
import {
	STORY_AGENCY_LOGO,
	STORY_TRAEGER_LOGO,
	storyTenant
} from './__storybook__/traegerFixture';

const withTenant =
	(tenant: TenantDataInterface | null, agencyLogo = ''): Decorator =>
	(Story) => {
		const store = createStore();
		store.set(agencyLogoAtom, agencyLogo);
		return (
			<JotaiProvider store={store}>
				<TenantContext.Provider
					value={{
						tenant,
						setTenant: () => {},
						updateTenantSettings: () => {}
					}}
				>
					<Story />
				</TenantContext.Provider>
			</JotaiProvider>
		);
	};

/*
 * The app hides `.header` (header.styles.scss, "clean Element-like UI"). The
 * stories lift that for review only, so the branding slot can be seen; this
 * frame changes nothing in the app.
 */
const reviewFrame: Decorator = (Story) => (
	<div className="headerStoryFrame">
		<style>{`.headerStoryFrame .header {
			display: flex !important;
			visibility: visible !important;
			height: auto !important;
			flex: none !important;
			padding: 16px 24px !important;
		}`}</style>
		<Story />
	</div>
);

const meta = {
	title: 'Organisms/Header',
	component: Header,
	tags: ['autodocs'],
	decorators: [reviewFrame],
	parameters: {
		// Figma: the full consultant session view (App.Oriso); the Header bar is the
		// top of this frame. Replace with a Header-only node link for a tighter match.
		design: {
			type: 'figma',
			url: 'https://www.figma.com/design/L2mOFNSGdxPPx1XA4HFAog/App.Oriso?node-id=316-17725'
		},
		docs: {
			description: {
				component: [
					'App header: the Träger name as title (fallback: the app title),',
					'the UI version toggle, and one branding mark — the agency logo',
					'if one is set, else the Träger logo, else the claim',
					'(ORISO-Frontend#2926, decision A option 2, 11 Dec 2026).',
					'',
					'The app currently hides `.header`; these stories show it for',
					'review only.'
				].join('\n')
			}
		}
	}
} satisfies Meta<typeof Header>;

export default meta;
type Story = StoryObj<typeof meta>;

/** No Träger in context: app title and the platform claim. */
export const Default: Story = {
	decorators: [withTenant(null)],
	play: async ({ canvas }) => {
		await expect(
			canvas.getByRole('heading', { level: 2 })
		).toHaveTextContent('Beratung');
		await expect(canvas.queryByRole('img')).toBeNull();
	}
};

/** The Träger has a logo and no agency logo is active. */
export const WithTraegerLogo: Story = {
	decorators: [withTenant(storyTenant())],
	play: async ({ canvas }) => {
		await expect(
			canvas.getByRole('heading', { level: 2 })
		).toHaveTextContent('Musterträger e.V.');
		const logo = canvas.getByRole('img', { name: /Musterträger e\.V\./ });
		await expect(logo).toBeVisible();
		await expect(logo).toHaveAttribute('src', STORY_TRAEGER_LOGO);
	}
};

/** The Träger has no logo: its name as title and its claim. */
export const TraegerWithoutLogo: Story = {
	decorators: [withTenant(storyTenant(''))],
	play: async ({ canvas }) => {
		await expect(
			canvas.getByRole('heading', { level: 2 })
		).toHaveTextContent('Musterträger e.V.');
		await expect(canvas.queryByRole('img')).toBeNull();
		await expect(canvas.getByText('Online. Anonym. Sicher.')).toBeVisible();
	}
};

/** An agency logo is active (e.g. in a chat session): it wins over the Träger logo. */
export const AgencyLogoWins: Story = {
	decorators: [withTenant(storyTenant(), STORY_AGENCY_LOGO)],
	play: async ({ canvas }) => {
		const logos = canvas.getAllByRole('img');
		await expect(logos).toHaveLength(1);
		await expect(logos[0]).toHaveAttribute('src', STORY_AGENCY_LOGO);
	}
};
