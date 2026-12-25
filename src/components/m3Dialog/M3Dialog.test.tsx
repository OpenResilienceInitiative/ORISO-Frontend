// @vitest-environment oriso-jsdom
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor
} from '@testing-library/react';
import { M3Dialog, M3DialogContainerContext } from './M3Dialog';
import { M3Snackbar } from '../m3Snackbar/M3Snackbar';

describe('M3Dialog', () => {
	afterEach(cleanup);

	it('draws a call decision as the handset, labelled (FE#2926)', () => {
		render(
			<M3Dialog
				open
				title="Kurz warten"
				onClose={() => undefined}
				actions={[
					{
						label: 'Nicht mehr warten',
						onClick: () => undefined,
						call: 'hangup',
						testId: 'stop'
					},
					{
						label: 'Erneut anklopfen',
						onClick: () => undefined,
						call: 'answer',
						testId: 'again'
					}
				]}
			/>
		);
		const stop = screen.getByTestId('stop');
		const again = screen.getByTestId('again');
		expect(stop.className).toContain('m3Dialog__action--hangup');
		expect(again.className).toContain('m3Dialog__action--answer');
		// The words stay visible and are the name; the handset is decoration.
		expect(stop.textContent).toBe('Nicht mehr warten');
		expect(stop.querySelector('svg')?.getAttribute('aria-hidden')).toBe(
			'true'
		);
	});

	it('makes a standing notice step aside until it closes', async () => {
		const screenWith = (open: boolean) => (
			<>
				<M3Snackbar
					message="Standing"
					testId="standing"
					yieldToOthers
				/>
				<M3Dialog open={open} title="Sure?" onClose={() => undefined} />
			</>
		);
		const { rerender } = render(screenWith(true));
		await waitFor(() =>
			expect(screen.queryByTestId('standing')).toBeNull()
		);

		rerender(screenWith(false));
		expect(await screen.findByTestId('standing')).toBeTruthy();
	});

	it('hands keyboard focus back to the notice action after the dialog it opened closes', async () => {
		const Screen = () => {
			const [open, setOpen] = React.useState(false);
			return (
				<>
					<M3Snackbar
						message="Standing"
						testId="standing"
						yieldToOthers
						action={{
							label: 'Enter key',
							onClick: () => setOpen(true)
						}}
					/>
					<M3Dialog
						open={open}
						title="Recovery key"
						closeLabel="Close"
						onClose={() => setOpen(false)}
					/>
				</>
			);
		};
		render(<Screen />);
		const action = screen.getByRole('button', { name: 'Enter key' });
		action.focus();
		fireEvent.click(action);

		await screen.findByRole('dialog');
		await waitFor(() =>
			expect(screen.queryByTestId('standing')).toBeNull()
		);

		fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });

		await waitFor(() =>
			expect(document.activeElement).toBe(
				screen.getByRole('button', { name: 'Enter key' })
			)
		);
	});

	it('renders the house anatomy: hero icon, title, description, body', () => {
		render(
			<M3Dialog
				title="Impressum"
				description="Wer die Plattform betreibt."
				icon={<svg data-testid="hero" />}
				onClose={() => undefined}
			>
				<p>Platzhaltertext.</p>
			</M3Dialog>
		);

		expect(screen.getByTestId('hero')).toBeTruthy();
		expect(screen.getByRole('heading', { name: 'Impressum' })).toBeTruthy();
		expect(screen.getByText('Wer die Plattform betreibt.')).toBeTruthy();
		expect(screen.getByText('Platzhaltertext.')).toBeTruthy();
	});

	// Frank (1 Dec 2026): a dialog about one person shows that person large
	// above the question — avatar, name, role — and names the dialog by them.
	it('shows a person hero above the title and names the dialog by it', () => {
		render(
			<M3Dialog
				title="Aus der Gruppe entfernen?"
				description="Die Person sieht diese Gruppe danach nicht mehr."
				hero={{
					media: <span data-testid="hero-avatar" />,
					label: 'Marge Simpson',
					detail: 'Kolleg:in'
				}}
				onClose={() => undefined}
			/>
		);

		const dialog = screen.getByRole('dialog', {
			name: 'Marge Simpson Aus der Gruppe entfernen?'
		});
		const hero = dialog.querySelector('.m3Dialog__hero')!;
		expect(hero.contains(screen.getByTestId('hero-avatar'))).toBe(true);
		expect(hero.textContent).toBe('Marge SimpsonKolleg:in');
		expect(
			hero.compareDocumentPosition(
				screen.getByRole('heading', {
					name: 'Aus der Gruppe entfernen?'
				})
			) & Node.DOCUMENT_POSITION_FOLLOWING
		).toBeTruthy();
	});

	/**
	 * The reason this component exists rather than a variant of `OrisoDialog`:
	 * a published legal text is longer than the sheet is tall, and only the
	 * body may scroll — otherwise the hero icon and the actions scroll away
	 * with it.
	 */
	it('puts the scroll region on the body and gives it a keyboard tab stop', () => {
		const { container } = render(
			<M3Dialog title="Datenschutz" onClose={() => undefined}>
				<p>Langer Text.</p>
			</M3Dialog>
		);

		const body = container.ownerDocument.querySelector('.m3Dialog__body');
		expect(body).toBeTruthy();
		// WCAG 2.1.1: without the tab stop a keyboard-only reader cannot scroll
		// the rest of the text at all.
		expect(body?.getAttribute('tabindex')).toBe('0');
	});

	it('renders the actions in the given order and calls each handler', () => {
		const onCancel = vi.fn();
		const onConfirm = vi.fn();

		render(
			<M3Dialog
				title="Beenden?"
				onClose={() => undefined}
				actions={[
					{ label: 'Abbrechen', onClick: onCancel },
					{ label: 'Beenden', onClick: onConfirm, primary: true }
				]}
			/>
		);

		const buttons = screen
			.getAllByRole('button')
			.filter((button) => button.className.includes('m3Dialog__action'));
		expect(buttons.map((button) => button.textContent)).toEqual([
			'Abbrechen',
			'Beenden'
		]);

		fireEvent.click(screen.getByText('Abbrechen'));
		expect(onCancel).toHaveBeenCalledTimes(1);
		expect(onConfirm).not.toHaveBeenCalled();

		fireEvent.click(screen.getByText('Beenden'));
		expect(onConfirm).toHaveBeenCalledTimes(1);
	});

	it('keeps completion outside the scrolling body and retains default actions', () => {
		const onConfirm = vi.fn();
		render(
			<M3Dialog
				title="Termin buchen"
				onClose={() => undefined}
				footerContent={
					<label>
						<input type="checkbox" />
						Zustimmung
					</label>
				}
				actions={[
					{ label: 'Beitreten', onClick: onConfirm, primary: true }
				]}
			>
				<p>Anmeldedaten.</p>
			</M3Dialog>
		);

		const checkbox = screen.getByRole('checkbox', { name: 'Zustimmung' });
		expect(checkbox.closest('.m3Dialog__body')).toBeNull();
		expect(checkbox.closest('.m3Dialog__footer')).toBeTruthy();
		expect(
			screen
				.getByText('Anmeldedaten.')
				.closest('.m3Dialog__body')
				?.getAttribute('tabindex')
		).toBe('0');
		fireEvent.click(screen.getByRole('button', { name: 'Beitreten' }));
		expect(onConfirm).toHaveBeenCalledTimes(1);
	});

	it('allows a custom completion action in the pinned action row', () => {
		render(
			<M3Dialog
				title="Termin buchen"
				onClose={() => undefined}
				actions={[
					{ label: 'Default action', onClick: () => undefined }
				]}
				actionsContent={
					<button type="button">Gespräch beginnen</button>
				}
			/>
		);

		expect(
			screen.queryByRole('button', { name: 'Default action' })
		).toBeNull();
		const action = screen.getByRole('button', {
			name: 'Gespräch beginnen'
		});
		expect(action.closest('.m3Dialog__actions')).toBeTruthy();
		expect(action.closest('.m3Dialog__body')).toBeNull();
	});

	/**
	 * Only the confirming action carries colour. A row where every button is
	 * primary reads as "all equally likely", which is exactly what the M3
	 * neutral/primary split exists to prevent.
	 */
	it('colours only the primary action', () => {
		render(
			<M3Dialog
				title="Beenden?"
				onClose={() => undefined}
				actions={[
					{ label: 'Abbrechen', onClick: () => undefined },
					{
						label: 'Beenden',
						onClick: () => undefined,
						primary: true
					}
				]}
			/>
		);

		expect(
			screen.getByText('Abbrechen').className.includes('--primary')
		).toBe(false);
		expect(
			screen.getByText('Beenden').className.includes('--primary')
		).toBe(true);
	});

	it('marks the error variant so the error role can paint it', () => {
		const { baseElement } = render(
			<M3Dialog
				severity="error"
				title="Senden fehlgeschlagen"
				onClose={() => undefined}
			/>
		);

		expect(baseElement.querySelector('.m3Dialog--error')).toBeTruthy();
	});

	it('does not mark a plain message box as an error', () => {
		const { baseElement } = render(
			<M3Dialog title="Gespeichert" onClose={() => undefined} />
		);

		expect(baseElement.querySelector('.m3Dialog--error')).toBeNull();
	});

	it('names the ✕ with the caller-supplied label', () => {
		render(
			<M3Dialog
				title="Impressum"
				closeLabel="Schließen"
				onClose={() => undefined}
			/>
		);

		// The label is translated by the caller — the dialog itself never calls
		// `t`, so a hardcoded English name here would reach every locale.
		expect(
			screen.getByTestId('m3-dialog-close').getAttribute('aria-label')
		).toBe('Schließen');
	});

	it('closes via the ✕ affordance and can be built without one', () => {
		const onClose = vi.fn();
		const { rerender } = render(
			<M3Dialog title="Hinweis" onClose={onClose} />
		);

		fireEvent.click(screen.getByTestId('m3-dialog-close'));
		expect(onClose).toHaveBeenCalledTimes(1);

		rerender(
			<M3Dialog title="Hinweis" onClose={onClose} closable={false} />
		);
		expect(screen.queryByTestId('m3-dialog-close')).toBeNull();
	});

	it('names itself to assistive technology through title and description', () => {
		render(
			<M3Dialog
				title="Impressum"
				description="Wer die Plattform betreibt."
				onClose={() => undefined}
			/>
		);

		const dialog = screen.getByRole('dialog');
		const heading = screen.getByRole('heading', { name: 'Impressum' });
		expect(dialog.getAttribute('aria-labelledby')).toBe(
			heading.getAttribute('id')
		);
		expect(dialog.getAttribute('aria-describedby')).toBe(
			screen.getByText('Wer die Plattform betreibt.').getAttribute('id')
		);
	});

	it('renders full-screen with a DOM id when asked (#1377)', () => {
		render(
			<M3Dialog
				title="Filter"
				id="filter-dialog"
				fullScreen
				onClose={() => undefined}
			/>
		);
		const surface = document.getElementById('filter-dialog');
		expect(surface).not.toBeNull();
		expect(surface?.className).toContain('m3Dialog__surface');
		expect(document.querySelector('.m3Dialog--fullScreen')).not.toBeNull();
	});

	it('keeps outside controls reachable when asked to, and hides the page otherwise', async () => {
		const withOutside = (reachable: boolean) => (
			<>
				<div id="page">
					<div data-testid="outside">
						<button type="button">End</button>
					</div>
				</div>
				<M3Dialog
					title="People"
					onClose={() => undefined}
					reachableOutside={
						reachable
							? document.getElementById('outside-host')
							: null
					}
				/>
			</>
		);
		const host = document.createElement('div');
		host.id = 'outside-host';
		document.body.appendChild(host);
		const { unmount } = render(withOutside(true), { container: host });
		await waitFor(() =>
			expect(screen.getByRole('dialog', { name: 'People' })).toBeTruthy()
		);
		// The host is the outside control; it stays visible to assistive technology.
		await waitFor(() =>
			expect(host.getAttribute('aria-hidden')).toBeNull()
		);
		unmount();
		host.remove();

		const plainHost = document.createElement('div');
		document.body.appendChild(plainHost);
		render(withOutside(false), { container: plainHost });
		await waitFor(() =>
			expect(plainHost.getAttribute('aria-hidden')).toBe('true')
		);
		plainHost.remove();
	});
	it('lets the focus leave a dialog opened inside a host such as the practice phone', async () => {
		const PhoneWithDialog = () => {
			const [phone, setPhone] = React.useState<HTMLElement | null>(null);
			return (
				<>
					<button type="button">Pause preview</button>
					<div ref={setPhone} data-testid="phone">
						<M3DialogContainerContext.Provider value={phone}>
							{phone && (
								<M3Dialog
									title="Call info"
									onClose={() => undefined}
								/>
							)}
						</M3DialogContainerContext.Provider>
					</div>
				</>
			);
		};
		render(<PhoneWithDialog />);
		const dialog = await screen.findByRole('dialog', { name: 'Call info' });
		expect(screen.getByTestId('phone').contains(dialog)).toBe(true);

		const pause = screen.getByRole('button', { name: 'Pause preview' });
		pause.focus();
		fireEvent.focusIn(pause);
		// The preview around the phone owns the focus scope, not the demo dialog.
		await new Promise((resolve) => setTimeout(resolve, 60));
		expect(document.activeElement).toBe(pause);
	});

	it('releases keyboard focus once a kept-mounted dialog with outside controls closes', async () => {
		const host = document.createElement('div');
		host.id = 'trap-host';
		document.body.appendChild(host);
		const page = document.createElement('button');
		page.textContent = 'Page action';
		document.body.appendChild(page);
		const view = (open: boolean) => (
			<M3Dialog
				title="People"
				open={open}
				keepMounted
				onClose={() => undefined}
				reachableOutside={host}
			/>
		);
		const { rerender } = render(view(true));
		await waitFor(() =>
			expect(screen.getByRole('dialog', { name: 'People' })).toBeTruthy()
		);

		rerender(view(false));
		await waitFor(() => {
			page.focus();
			expect(document.activeElement).toBe(page);
		});
		page.remove();
		host.remove();
	});
});
