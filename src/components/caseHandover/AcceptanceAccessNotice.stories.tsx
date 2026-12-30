import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { useTranslation } from 'react-i18next';
import { AcceptanceAccessNotice } from './AcceptanceAccessNotice';
import { CaseHandoverSystemMessageCard } from './CaseHandoverClientCards';
import {
	MessageContextShell,
	desktop1440Globals,
	phone390Globals,
	tablet834Globals
} from '../message/messageStoryShell';
import { UserDataContext } from '../../globalState/context/UserDataContext';
import { AUTHORITIES } from '../../globalState';
import { mockUserData } from '../message/MessageItemComponent.mocks';
import { endpoints } from '../../resources/scripts/endpoints';

type Rule =
	| 'ASK_BEFORE_ACCESS'
	| 'INFORM'
	| 'ALWAYS_ASK'
	| 'TEAM_COUNSELLING'
	| 'NO_ADDITIONAL_ACCESS';

/** Only the HTTP boundary is synthetic: rule, preference and save/readback. */
const Transport = ({
	rule,
	children
}: {
	rule: Rule;
	children: React.ReactNode;
}) => {
	const [ready, setReady] = React.useState(false);
	React.useEffect(() => {
		const previous = globalThis.fetch;
		let alwaysAsk = rule === 'ALWAYS_ASK';
		const json = (body: unknown) =>
			new Response(JSON.stringify(body), {
				status: 200,
				headers: { 'Content-Type': 'application/json' }
			});
		globalThis.fetch = async (input, init) => {
			const request = input instanceof Request ? input : null;
			const url = request?.url ?? String(input);
			if (url.endsWith('/1/case-handover/consent-rule'))
				return json({
					sessionId: 1,
					rule:
						alwaysAsk && rule !== 'TEAM_COUNSELLING'
							? 'ALWAYS_ASK'
							: rule === 'ALWAYS_ASK'
								? 'INFORM'
								: rule,
					someAccessWithoutAsking: rule !== 'ASK_BEFORE_ACCESS'
				});
			if (url.endsWith('/1/case-handover/consent-preference')) {
				if ((init?.method ?? request?.method) === 'PUT')
					alwaysAsk = JSON.parse(
						String(init?.body ?? (await request.clone().text()))
					).alwaysAskBeforeAdditionalAccess;
				return json({
					sessionId: 1,
					alwaysAskBeforeAdditionalAccess: alwaysAsk
				});
			}
			if (url.endsWith(`${endpoints.agencyServiceBase}/5`))
				return json([
					{
						id: 5,
						name: 'Beratungsstelle Nord',
						url: 'www.nord.example.org'
					}
				]);
			return previous(input, init);
		};
		setReady(true);
		return () => {
			globalThis.fetch = previous;
		};
	}, [rule]);
	return ready ? <>{children}</> : null;
};

const Card = ({ supervisionActive }: { supervisionActive?: boolean }) => {
	const { t } = useTranslation();
	return (
		<CaseHandoverSystemMessageCard title={t('caseHandover.accepted.title')}>
			<AcceptanceAccessNotice
				sessionId={1}
				counsellor={{ displayName: 'Maggie M.' }}
				agency={{ id: 5, name: 'Beratungsstelle Nord' }}
				supervisionActive={supervisionActive}
			/>
		</CaseHandoverSystemMessageCard>
	);
};

const Fixture = ({
	rule,
	supervisionActive
}: {
	rule: Rule;
	supervisionActive?: boolean;
}) => {
	const userData = React.useMemo(
		() =>
			mockUserData({
				userId: 'asker-storybook',
				grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT]
			}),
		[]
	);
	return (
		<MessageContextShell>
			<UserDataContext.Provider
				value={{
					userData,
					setUserData: () => {},
					reloadUserData: async () => userData
				}}
			>
				<Transport rule={rule}>
					<Card supervisionActive={supervisionActive} />
				</Transport>
			</UserDataContext.Provider>
		</MessageContextShell>
	);
};

const meta = {
	title: 'Chat/System messages/Acceptance notice',
	component: AcceptanceAccessNotice,
	tags: ['autodocs'],
	args: { sessionId: 1 },
	parameters: { layout: 'fullscreen' },
	globals: desktop1440Globals
} satisfies Meta<typeof AcceptanceAccessNotice>;
export default meta;
type Story = StoryObj<typeof meta>;

const variant = (rule: Rule): Story => ({
	render: () => <Fixture rule={rule} />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(await canvas.findByText('Maggie M.')).toBeVisible();
		if (rule !== 'NO_ADDITIONAL_ACCESS')
			await waitFor(() =>
				expect(canvas.getByRole('status')).toBeVisible()
			);
	}
});

export const ApprovalBeforeAccess = variant('ASK_BEFORE_ACCESS');
export const SavedAlwaysAsk = variant('ALWAYS_ASK');
export const TeamCounselling = variant('TEAM_COUNSELLING');
export const NoAdditionalAccess = variant('NO_ADDITIONAL_ACCESS');

/** Turning access without asking off asks first, then confirms in place. */
export const InformationWithSwitch: Story = {
	render: () => <Fixture rule="INFORM" />,
	globals: { locale: 'de' },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const control = await canvas.findByRole('switch');
		await expect(control).toBeChecked();
		await userEvent.click(control);
		await userEvent.click(
			await within(canvasElement.ownerDocument.body).findByRole(
				'button',
				{ name: 'Ja, jedes Mal fragen' }
			)
		);
		await waitFor(() =>
			expect(
				canvas.getByText('Sie werden jetzt immer vorher gefragt')
			).toBeVisible()
		);
		await expect(canvas.getByRole('switch')).not.toBeChecked();
	}
};
export const Phone390: Story = {
	...variant('INFORM'),
	globals: phone390Globals
};
export const Tablet834: Story = {
	...variant('INFORM'),
	globals: tablet834Globals
};

/** #1315: the rule covers case access only, so supervision is named too. */
export const WithStandingSupervision: Story = {
	render: () => <Fixture rule="ASK_BEFORE_ACCESS" supervisionActive />,
	globals: { locale: 'de' },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByText(/liest eine Supervisor:in/)
		).toBeVisible();
	}
};
