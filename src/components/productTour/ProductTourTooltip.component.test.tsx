// @vitest-environment oriso-jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { ProductTourTooltip } from './ProductTourTooltip';

const translations: Record<string, string> = {
	't.title': 'Erstanfragen',
	't.content': 'Hier finden Sie <br /> eine Übersicht.',
	'walkthrough.step.next': 'Weiter',
	'walkthrough.step.prev': 'Zurück',
	'walkthrough.step.skipStep': 'Schritt überspringen',
	'walkthrough.step.done': 'Fertig',
	'walkthrough.step.step': 'Schritt',
	'walkthrough.step.of': 'von',
	'walkthrough.close': 'Rundgang schließen'
};

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string) => translations[key] ?? key,
		i18n: { language: 'de', resolvedLanguage: 'de' }
	})
}));

// The Button import chain reaches lottie through the Overlay barrel, which
// crashes in jsdom; stub the animation player.
vi.mock('lottie-react', () => ({ default: () => null }));

// vitest has no svgr transform for ReactComponent svg imports.
vi.mock('../../resources/img/icons/x.svg', () => ({
	ReactComponent: (props: any) => <svg {...props} />
}));

const baseProps = (over: Record<string, any> = {}) => ({
	index: 1,
	size: 5,
	isLastStep: false,
	continuous: true,
	step: {
		title: 't.title',
		content: 't.content'
	},
	backProps: { 'onClick': vi.fn(), 'aria-label': 'back' },
	closeProps: { 'onClick': vi.fn(), 'aria-label': 'close' },
	primaryProps: { 'onClick': vi.fn(), 'aria-label': 'primary' },
	skipProps: { 'onClick': vi.fn(), 'aria-label': 'skip' },
	tooltipProps: { 'aria-modal': true },
	controls: {
		next: vi.fn(),
		prev: vi.fn(),
		skip: vi.fn(),
		close: vi.fn()
	},
	...over
});

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

describe('ProductTourTooltip', () => {
	it('renders the translated title and html content as a dialog', () => {
		render(<ProductTourTooltip {...(baseProps() as any)} />);

		expect(screen.getByRole('alertdialog')).toBeTruthy();
		expect(screen.getByText('Erstanfragen')).toBeTruthy();
		expect(
			screen.getByText(/eine Übersicht/, { exact: false })
		).toBeTruthy();
	});

	it('shows step progress and bullet indicators', () => {
		render(<ProductTourTooltip {...(baseProps() as any)} />);

		expect(screen.getByText('Schritt 2 von 5')).toBeTruthy();
		expect(
			screen
				.getByRole('alertdialog')
				.querySelectorAll('.productTourTooltip__bullet')
		).toHaveLength(5);
	});

	it('hides the back button on the first step', () => {
		render(<ProductTourTooltip {...(baseProps({ index: 0 }) as any)} />);

		expect(screen.queryByText('Zurück')).toBeNull();
		expect(screen.getByText('Weiter')).toBeTruthy();
	});

	it('wires next, back and close to the joyride tour controls', () => {
		const props = baseProps();
		render(<ProductTourTooltip {...(props as any)} />);

		fireEvent.click(screen.getByText('Weiter'));
		fireEvent.click(screen.getByText('Zurück'));
		fireEvent.click(screen.getByLabelText('Rundgang schließen'));

		expect(props.controls.next).toHaveBeenCalled();
		expect(props.controls.prev).toHaveBeenCalled();
		expect(props.controls.skip).toHaveBeenCalled();
	});

	it('strips scriptable markup from translated content', () => {
		translations['t.evil'] =
			'Sicher<br /><script>window.hacked = true;</script><img src=x onerror="window.hacked=true" />';
		render(
			<ProductTourTooltip
				{...(baseProps({
					step: { title: 't.title', content: 't.evil' }
				}) as any)}
			/>
		);

		const content = document.querySelector('.productTourTooltip__content')!;
		expect(content.innerHTML).not.toContain('<script');
		expect(content.innerHTML).not.toContain('onerror');
		expect(content.innerHTML).toContain('<br');
		expect((window as any).hacked).toBeUndefined();
	});

	it('labels the final step with the done label', () => {
		render(
			<ProductTourTooltip
				{...(baseProps({ index: 4, isLastStep: true }) as any)}
			/>
		);

		expect(screen.getByText('Fertig')).toBeTruthy();
		expect(screen.queryByText('Weiter')).toBeNull();
	});

	describe('steps that cannot be undone (hideBack)', () => {
		const irreversible = (over: Record<string, any> = {}) =>
			baseProps({
				step: {
					title: 't.title',
					content: 't.content',
					data: { hideBack: true }
				},
				...over
			});

		it('hides Back although an earlier step exists, and keeps Next', () => {
			render(<ProductTourTooltip {...(irreversible() as any)} />);

			expect(screen.queryByText('Zurück')).toBeNull();
			expect(screen.getByText('Weiter')).toBeTruthy();
		});

		it('keeps the close button working', () => {
			const props = irreversible();
			render(<ProductTourTooltip {...(props as any)} />);

			fireEvent.click(screen.getByLabelText('Rundgang schließen'));

			expect(props.controls.skip).toHaveBeenCalled();
		});

		it('still shows Back on steps without the flag', () => {
			render(<ProductTourTooltip {...(baseProps() as any)} />);

			expect(screen.getByText('Zurück')).toBeTruthy();
		});

		it('renders no empty actions row when a self-advancing step hides Back', () => {
			render(
				<ProductTourTooltip
					{...(baseProps({
						step: {
							title: 't.title',
							content: 't.content',
							data: {
								advanceOn: { type: 'click' },
								hideBack: true
							}
						}
					}) as any)}
				/>
			);

			expect(
				document.querySelector('.productTourTooltip__actions')
			).toBeNull();
		});
	});

	describe('self-advancing steps (advanceOn)', () => {
		const advancing = (over: Record<string, any> = {}) =>
			baseProps({
				step: {
					title: 't.title',
					content: 't.content',
					data: { advanceOn: { type: 'click' } }
				},
				...over
			});

		it('hides Next because the step finishes through the user action', () => {
			render(<ProductTourTooltip {...(advancing() as any)} />);

			expect(screen.queryByText('Weiter')).toBeNull();
		});

		it('continues a skippable action without closing the tour', () => {
			const props = advancing();
			const onSkipStep = vi.fn();
			render(
				<ProductTourTooltip
					{...(props as any)}
					onSkipStep={onSkipStep}
					step={{
						...props.step,
						data: { advanceOn: { type: 'click' }, skipTo: 'done' }
					}}
				/>
			);

			fireEvent.click(screen.getByText('Schritt überspringen'));
			expect(onSkipStep).toHaveBeenCalledOnce();
			expect(props.controls.next).not.toHaveBeenCalled();
			expect(props.controls.skip).not.toHaveBeenCalled();
			expect(screen.queryByText('Weiter')).toBeNull();
		});

		it('offers Next and Skip together while an exercise form is open', () => {
			const props = baseProps();
			const onSkipStep = vi.fn();
			render(
				<ProductTourTooltip
					{...(props as any)}
					onSkipStep={onSkipStep}
					step={{
						...props.step,
						disableFocusTrap: true,
						data: { skipTo: 'done' }
					}}
				/>
			);

			expect(
				screen.getByRole('alertdialog').hasAttribute('aria-modal')
			).toBe(false);
			expect(screen.getByRole('button', { name: 'Weiter' })).toBeTruthy();
			fireEvent.click(screen.getByText('Schritt überspringen'));
			expect(onSkipStep).toHaveBeenCalledOnce();
			expect(props.controls.next).not.toHaveBeenCalled();
		});

		it('also hides the done label on a last step that advances by itself', () => {
			render(
				<ProductTourTooltip
					{...(advancing({ index: 4, isLastStep: true }) as any)}
				/>
			);

			expect(screen.queryByText('Fertig')).toBeNull();
		});

		it('keeps Back and the close button working', () => {
			const props = advancing();
			render(<ProductTourTooltip {...(props as any)} />);

			fireEvent.click(screen.getByText('Zurück'));
			fireEvent.click(screen.getByLabelText('Rundgang schließen'));

			expect(props.controls.prev).toHaveBeenCalled();
			expect(props.controls.skip).toHaveBeenCalled();
		});

		it('renders no empty actions row on a first step without Back', () => {
			render(
				<ProductTourTooltip {...(advancing({ index: 0 }) as any)} />
			);

			expect(
				document.querySelector('.productTourTooltip__actions')
			).toBeNull();
		});

		it('shows Next for steps whose data carries no advanceOn', () => {
			render(
				<ProductTourTooltip
					{...(baseProps({
						step: {
							title: 't.title',
							content: 't.content',
							data: {}
						}
					}) as any)}
				/>
			);

			expect(screen.getByText('Weiter')).toBeTruthy();
		});
	});
});
