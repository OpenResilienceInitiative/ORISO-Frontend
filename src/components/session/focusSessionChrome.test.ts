// @vitest-environment oriso-jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { focusSessionChromeOnPointerDown } from './focusSessionChrome';

const press = (target: HTMLElement, currentTarget: HTMLElement) =>
	focusSessionChromeOnPointerDown({ target, currentTarget } as any);

describe('focusSessionChromeOnPointerDown', () => {
	afterEach(() => {
		document.body.innerHTML = '';
	});

	const chrome = () => {
		const card = document.createElement('div');
		card.tabIndex = -1;
		document.body.appendChild(card);
		const focus = vi.spyOn(card, 'focus');
		return { card, focus };
	};

	it('focuses the session chrome when clicking outside the composer', () => {
		const { card, focus } = chrome();
		const text = document.createElement('p');
		card.appendChild(text);

		press(text, card);

		expect(focus).toHaveBeenCalledWith({ preventScroll: true });
	});

	it('does not steal focus when the composer is the click target', () => {
		const { card, focus } = chrome();
		const composer = document.createElement('div');
		composer.className = 'textarea';
		const inner = document.createElement('span');
		composer.appendChild(inner);
		card.appendChild(composer);

		press(inner, card);

		expect(focus).not.toHaveBeenCalled();
	});

	it('ignores presses inside a portal opened from the session', () => {
		// A topic row of the recommend dialog's autocomplete: rendered under
		// <body>, yet React bubbles its mousedown to the card's handler.
		const { card, focus } = chrome();
		const listbox = document.createElement('ul');
		listbox.setAttribute('role', 'listbox');
		const option = document.createElement('li');
		option.setAttribute('role', 'option');
		option.tabIndex = -1;
		const label = document.createElement('span');
		option.appendChild(label);
		listbox.appendChild(option);
		document.body.appendChild(listbox);

		press(label, card);

		expect(focus).not.toHaveBeenCalled();
	});
});
