// @vitest-environment oriso-jsdom
import * as React from 'react';
import {
	cleanup,
	fireEvent,
	render,
	screen,
	within
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { DirectLink } from '../conversationCreate/directLink/directLink';
import { DirectLinkEditDialog } from './DirectLinkEditDialog';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, options?: Record<string, unknown>) =>
			options ? `${key}:${JSON.stringify(options)}` : key,
		i18n: { language: 'de', resolvedLanguage: 'de' }
	})
}));

const flyer: DirectLink = {
	id: '7',
	name: 'Flyer Schule',
	topic: 'Schulden',
	topicId: 3,
	agencyId: 11,
	medium: 'VIDEO',
	temporary: true,
	active: true,
	url: 'https://app.example/invite/abc'
};

const renderDialog = (link: DirectLink) => {
	const onSave = vi.fn();
	render(
		<DirectLinkEditDialog
			link={link}
			topics={[]}
			onClose={vi.fn()}
			onSave={onSave}
		/>
	);
	return {
		onSave,
		dialog: screen.getByTestId('direct-link-edit-dialog')
	};
};

const dateField = (dialog: HTMLElement) =>
	within(dialog).getByLabelText(
		'directLink.edit.scheduledAt'
	) as HTMLInputElement;

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

/* FE#2926: a date on a link books a real appointment; no more notes. */
describe('DirectLinkEditDialog: a date books an appointment', () => {
	it('sends a new date as an appointment of one hour, valid 24 h after its end', () => {
		const { dialog, onSave } = renderDialog(flyer);
		fireEvent.change(dateField(dialog), {
			target: { value: '2099-11-20T14:30' }
		});
		fireEvent.click(within(dialog).getByTestId('direct-link-edit-save'));

		expect(onSave).toHaveBeenCalledWith(flyer, {
			appointment: {
				startTime: new Date('2099-11-20T14:30').toISOString(),
				endTime: new Date('2099-11-20T15:30').toISOString()
			},
			validityAfterEndMinutes: 24 * 60
		});
	});

	it('no longer says the date is only for orientation', () => {
		const { dialog } = renderDialog(flyer);
		expect(
			within(dialog).queryByText(/directLink\.card\.scheduledAtHint/)
		).toBeNull();
		fireEvent.change(dateField(dialog), {
			target: { value: '2099-11-20T14:30' }
		});
		expect(
			within(dialog).queryByText(/directLink\.card\.scheduledAtHint/)
		).toBeNull();
	});

	it('says before saving that the link ends after the appointment', () => {
		const { dialog } = renderDialog(flyer);
		expect(
			within(dialog).queryByTestId('direct-link-edit-validity')
		).toBeNull();
		fireEvent.change(dateField(dialog), {
			target: { value: '2099-11-20T14:30' }
		});
		const sentence = within(dialog).getByTestId(
			'direct-link-edit-validity'
		);
		expect(sentence.textContent).toContain('directLink.edit.validUntil');
		expect(sentence.textContent).toContain(
			'directInvitation.dialog.validity.hours'
		);
		expect(sentence.textContent).toContain('24');
	});

	it('moves an existing appointment with its own length and keeps its validity', () => {
		const link: DirectLink = {
			...flyer,
			appointment: {
				id: 'a1',
				start: new Date('2099-11-20T14:30').toISOString(),
				end: new Date('2099-11-20T15:15').toISOString()
			},
			validityMinutes: 0
		};
		const { dialog, onSave } = renderDialog(link);
		expect(dateField(dialog).value).toBe('2099-11-20T14:30');
		expect(
			within(dialog).getByTestId('direct-link-edit-validity').textContent
		).toContain('directLink.edit.validUntilEnd');
		fireEvent.change(dateField(dialog), {
			target: { value: '2099-11-21T09:00' }
		});
		fireEvent.click(within(dialog).getByTestId('direct-link-edit-save'));

		expect(onSave).toHaveBeenCalledWith(link, {
			appointment: {
				startTime: new Date('2099-11-21T09:00').toISOString(),
				endTime: new Date('2099-11-21T09:45').toISOString()
			}
		});
	});
});

/* FE#2926: an old note stays as it is: shown, not converted, not re-sent. */
describe('DirectLinkEditDialog: an old date note', () => {
	const noted: DirectLink = {
		...flyer,
		scheduledAt: new Date(2099, 10, 20, 14, 30).toISOString()
	};

	it('shows the note read-only and does not re-send it', () => {
		const { dialog, onSave } = renderDialog(noted);
		const note = within(dialog).getByTestId('direct-link-edit-note');
		expect(note.textContent).toContain('14:30');
		expect(note.querySelector('input')).toBeNull();
		expect(dateField(dialog).value).toBe('');

		fireEvent.change(
			within(dialog).getByLabelText('directLink.edit.name'),
			{
				target: { value: 'Neu' }
			}
		);
		fireEvent.click(within(dialog).getByTestId('direct-link-edit-save'));
		expect(onSave).toHaveBeenCalledWith(noted, { name: 'Neu' });
	});

	it('can still remove the note', () => {
		const { dialog, onSave } = renderDialog(noted);
		fireEvent.click(
			within(dialog).getByRole('button', {
				name: 'directLink.edit.clearScheduledAt'
			})
		);
		expect(
			within(dialog).queryByTestId('direct-link-edit-note')
		).toBeNull();
		fireEvent.click(within(dialog).getByTestId('direct-link-edit-save'));
		expect(onSave).toHaveBeenCalledWith(noted, { clearScheduledAt: true });
	});

	it('keeps the old note when an appointment is booked', () => {
		const { dialog, onSave } = renderDialog(noted);
		fireEvent.change(dateField(dialog), {
			target: { value: '2099-11-20T14:30' }
		});
		fireEvent.click(within(dialog).getByTestId('direct-link-edit-save'));
		const update = onSave.mock.calls[0][1];
		expect(update.appointment).toBeDefined();
		expect(update).not.toHaveProperty('scheduledAt');
		expect(update).not.toHaveProperty('clearScheduledAt');
	});
});
