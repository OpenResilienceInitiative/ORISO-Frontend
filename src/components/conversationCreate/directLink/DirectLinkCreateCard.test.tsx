// @vitest-environment oriso-jsdom
import * as React from 'react';
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import {
	DirectLinkCreateCard,
	useDirectInvitationSetup
} from './DirectLinkCreateCard';

const create = vi.fn();
vi.mock('./useDirectLinks', () => ({
	useDirectLinks: () => ({ create })
}));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string) => key,
		i18n: { language: 'de' }
	})
}));
/* The dialog has its own tests; here it hands over what a counsellor chose. */
const dialog = vi.hoisted(() => ({
	props: null as any,
	value: null as any
}));
vi.mock('../../directInvitation/InvitationDialog', () => ({
	InvitationDialog: (props: any) => {
		dialog.props = props;
		return (
			<div data-testid="invitation-dialog">
				{props.error && <p role="alert">{props.error}</p>}
				<button
					type="button"
					onClick={() => props.onSubmit(dialog.value)}
				>
					submit-invitation
				</button>
			</div>
		);
	}
}));

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

const renderCard = () =>
	render(
		<DirectLinkCreateCard
			topics={[{ value: '4', label: 'Sucht' }]}
			agencies={[{ id: 11, topicIds: [4] }]}
			media={['CHAT', 'AUDIO', 'VIDEO']}
			onDone={vi.fn()}
			onCreated={vi.fn()}
		/>
	);

/* ORISO-Frontend#2142: the typed name wins over the topic label. */
describe('DirectLinkCreateCard', () => {
	/* #2252: the card picks topic, medium and name; the shared dialog adds
	   the appointment, the validity, who may come in and knocking. */
	it('opens the Direkteinladung dialog and sends its appointment and settings', async () => {
		create.mockResolvedValue({ id: '1' });
		dialog.value = {
			appointment: {
				start: new Date('2026-11-20T14:30:00Z'),
				end: new Date('2026-11-20T15:30:00Z')
			},
			link: { validityMinutes: 60, access: 'guests', knock: false }
		};
		renderCard();
		fireEvent.click(
			screen.getByRole('button', { name: 'directLink.medium.audio' })
		);
		expect(
			screen.queryByLabelText('directLink.card.scheduledAt')
		).toBeNull();
		fireEvent.change(screen.getByLabelText('directLink.card.name'), {
			target: { value: 'Termin Frau M.' }
		});
		fireEvent.click(
			screen.getByRole('button', { name: /directLink.card.create/ })
		);
		expect(create).not.toHaveBeenCalled();
		expect(dialog.props.variant).toBe('invitation');

		fireEvent.click(screen.getByText('submit-invitation'));

		await waitFor(() =>
			expect(create).toHaveBeenCalledWith({
				medium: 'AUDIO',
				topicId: 4,
				temporary: true,
				name: 'Termin Frau M.',
				appointment: {
					startTime: '2026-11-20T14:30:00.000Z',
					endTime: '2026-11-20T15:30:00.000Z'
				},
				validityAfterEndMinutes: 60,
				accessMode: 'GUESTS_ONLY',
				knock: false
			})
		);
		await waitFor(() =>
			expect(screen.queryByTestId('invitation-dialog')).toBeNull()
		);
	});

	/* FE#2597 *1: the dialog's Medium row wins over the card's choice. */
	it('creates the link with the medium chosen in the dialog', async () => {
		create.mockResolvedValue({ id: '1' });
		dialog.value = {
			appointment: null,
			link: { validityMinutes: null, access: 'both', knock: true },
			medium: 'CHAT'
		};
		renderCard();
		fireEvent.click(
			screen.getByRole('button', { name: 'directLink.medium.audio' })
		);
		fireEvent.click(
			screen.getByRole('button', { name: /directLink.card.create/ })
		);
		expect(dialog.props.initial).toEqual(
			expect.objectContaining({ medium: 'AUDIO' })
		);
		fireEvent.click(screen.getByText('submit-invitation'));
		await waitFor(() =>
			expect(create).toHaveBeenCalledWith(
				expect.objectContaining({ medium: 'CHAT' })
			)
		);
	});

	it('keeps the dialog open and says so when creating fails', async () => {
		create.mockRejectedValue(new Error('x'));
		dialog.value = {
			appointment: null,
			link: { validityMinutes: null, access: 'both', knock: true }
		};
		renderCard();
		fireEvent.click(
			screen.getByRole('button', { name: 'directLink.medium.video' })
		);
		fireEvent.click(
			screen.getByRole('button', { name: /directLink.card.create/ })
		);
		fireEvent.click(screen.getByText('submit-invitation'));

		expect((await screen.findByRole('alert')).textContent).toBe(
			'directLink.card.createFailed'
		);
		expect(screen.getByTestId('invitation-dialog')).toBeTruthy();
	});

	it('names the link after its topic when no name is typed', async () => {
		create.mockResolvedValue({ id: '1' });
		renderCard();
		fireEvent.click(
			screen.getByRole('button', { name: 'directLink.medium.chat' })
		);
		dialog.value = {
			appointment: null,
			link: { validityMinutes: null, access: 'accounts', knock: true }
		};
		fireEvent.click(
			screen.getByRole('button', { name: /directLink.card.create/ })
		);
		fireEvent.click(screen.getByText('submit-invitation'));
		await waitFor(() =>
			expect(create).toHaveBeenCalledWith({
				medium: 'CHAT',
				topicId: 4,
				temporary: false,
				name: 'Sucht',
				accessMode: 'ACCOUNTS_ONLY',
				knock: true
			})
		);
	});

	/* One invitation flow: the calendar's "Neue Person per Direkteinladung …"
	   opens this card with its slot and Art. */
	it("opens with the calendar's slot as appointment and its Art as medium", () => {
		const start = new Date('2026-11-20T14:00:00Z');
		const end = new Date('2026-11-20T15:00:00Z');
		render(
			<DirectLinkCreateCard
				topics={[{ value: '4', label: 'Sucht' }]}
				agencies={[{ id: 11, topicIds: [4] }]}
				media={['CHAT', 'AUDIO', 'VIDEO']}
				onDone={vi.fn()}
				initialMedium="AUDIO"
				preset={{ start, end, kind: 'phone' }}
			/>
		);
		expect(
			screen
				.getByRole('button', { name: 'directLink.medium.audio' })
				.getAttribute('aria-pressed')
		).toBe('true');
		fireEvent.click(
			screen.getByRole('button', { name: /directLink.card.create/ })
		);
		expect(dialog.props.initial).toEqual({
			start,
			end,
			withAppointment: true,
			/* FE#2597 *1: the card's medium preselects the Medium row. */
			medium: 'AUDIO'
		});
	});

	it('ignores a preselected medium the counsellor may not use', () => {
		render(
			<DirectLinkCreateCard
				topics={[{ value: '4', label: 'Sucht' }]}
				agencies={[{ id: 11, topicIds: [4] }]}
				media={['CHAT']}
				onDone={vi.fn()}
				initialMedium="VIDEO"
			/>
		);
		expect(
			screen
				.getByRole('button', { name: 'directLink.medium.chat' })
				.getAttribute('aria-pressed')
		).not.toBe('true');
	});
});

/* #2494 *1: from the calendar the popup stands alone and asks Thema and
   Name itself; the Art decided the medium. */
describe('useDirectInvitationSetup — calendar popup', () => {
	const start = new Date('2026-11-25T10:00:00Z');
	const end = new Date('2026-11-25T11:00:00Z');
	const Harness = ({ onCreated }: { onCreated: () => void }) => {
		const setup = useDirectInvitationSetup({
			topics: [
				{ value: '4', label: 'Sucht' },
				{ value: '5', label: 'Schulden' }
			],
			agencies: [{ id: 11, topicIds: [4, 5] }],
			preset: { start, end, kind: 'video' },
			onCreated
		});
		return (
			<>
				<button
					type="button"
					onClick={() => setup.startWithDetails('VIDEO')}
				>
					open-popup
				</button>
				{setup.dialog}
			</>
		);
	};

	it('asks for topic and name, keeps the slot, and creates the link from them', async () => {
		create.mockResolvedValue({ id: '9' });
		const onCreated = vi.fn();
		render(<Harness onCreated={onCreated} />);
		fireEvent.click(screen.getByText('open-popup'));
		expect(dialog.props.linkDetails.topics).toHaveLength(2);
		expect(dialog.props.known).toEqual({ slot: true });
		expect(dialog.props.description).toBe(
			'directInvitation.fromCalendarPopup'
		);
		expect(dialog.props.initial).toEqual({
			start,
			end,
			withAppointment: true,
			/* FE#2597 *1: the card's medium preselects the Medium row. */
			medium: 'VIDEO'
		});
		dialog.value = {
			appointment: null,
			link: { validityMinutes: null, access: 'accounts', knock: true },
			linkDetails: { topic: '5', name: 'Frau M.' }
		};
		fireEvent.click(screen.getByText('submit-invitation'));
		await waitFor(() =>
			expect(create).toHaveBeenCalledWith({
				medium: 'VIDEO',
				topicId: 5,
				temporary: false,
				name: 'Frau M.',
				accessMode: 'ACCOUNTS_ONLY',
				knock: true
			})
		);
		expect(onCreated).toHaveBeenCalledWith({ id: '9' });
	});

	it('passes a failed topic load and its retry to the open popup', () => {
		const retry = vi.fn();
		const Failed = () => {
			const setup = useDirectInvitationSetup({
				topics: [],
				agencies: [],
				preset: { start, end },
				topicsLoadFailed: true,
				onRetryTopics: retry,
				onCreated: vi.fn()
			});
			return (
				<>
					<button
						type="button"
						onClick={() => setup.startWithDetails('CHAT')}
					>
						open-popup
					</button>
					{setup.dialog}
				</>
			);
		};
		render(<Failed />);
		fireEvent.click(screen.getByText('open-popup'));
		expect(dialog.props.linkDetails.loadFailed).toBe(true);
		dialog.props.linkDetails.onRetry();
		expect(retry).toHaveBeenCalledTimes(1);
	});
});
