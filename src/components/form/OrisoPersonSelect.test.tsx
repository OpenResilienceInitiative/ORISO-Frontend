// @vitest-environment oriso-jsdom

import * as React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import {
	OrisoPersonSelect,
	filterPersonOptions,
	type OrisoPersonOption
} from './OrisoPersonSelect';

const PEOPLE: OrisoPersonOption[] = [
	{ id: 'h1', name: 'Hugo Simpson', secondary: 'hugo.simpson · Nord' },
	{
		id: 'h2',
		name: 'Hugo Simpson',
		secondary: 'hugo.trail · Süd',
		keywords: ['hugo@trail.example']
	},
	{ id: 'a', name: 'Ayşe Müller', secondary: 'ayse.mueller' },
	{ id: 'n', name: 'Ned Flanders' }
];

describe('filterPersonOptions', () => {
	it('matches every typed word anywhere, in any order', () => {
		expect(
			filterPersonOptions(PEOPLE, 'simp hugo').map((p) => p.id)
		).toEqual(['h1', 'h2']);
	});

	it('searches the second line and hidden keywords', () => {
		expect(filterPersonOptions(PEOPLE, 'süd').map((p) => p.id)).toEqual([
			'h2'
		]);
		expect(
			filterPersonOptions(PEOPLE, 'hugo@trail').map((p) => p.id)
		).toEqual(['h2']);
	});

	it('ignores case and accents', () => {
		expect(
			filterPersonOptions(PEOPLE, 'AYSE MULLER').map((p) => p.id)
		).toEqual(['a']);
	});

	it('returns everyone for an empty query', () => {
		expect(filterPersonOptions(PEOPLE, '  ')).toHaveLength(4);
	});
});

describe('OrisoPersonSelect', () => {
	afterEach(cleanup);

	it('tells same-named people apart and returns the chosen id', () => {
		const onChange = vi.fn();
		render(
			<OrisoPersonSelect
				label="Kolleg:in"
				options={PEOPLE}
				value=""
				onChange={onChange}
			/>
		);
		const input = screen.getByRole('combobox', { name: 'Kolleg:in' });
		// MUI resets the text of an unfocused field; a user's field has focus.
		input.focus();
		fireEvent.change(input, { target: { value: 'hugo' } });
		const options = screen.getAllByRole('option');
		expect(options.map((o) => o.textContent)).toEqual([
			'Hugo Simpsonhugo.simpson · Nord',
			'Hugo Simpsonhugo.trail · Süd'
		]);
		fireEvent.click(options[1]);
		expect(onChange).toHaveBeenCalledWith('h2');
	});

	it('shows everyone again when reopened with a person chosen', () => {
		render(
			<OrisoPersonSelect
				label="Kolleg:in"
				options={PEOPLE}
				value="n"
				onChange={() => undefined}
			/>
		);
		const input = screen.getByRole('combobox', { name: 'Kolleg:in' });
		expect((input as HTMLInputElement).value).toBe('Ned Flanders');
		fireEvent.mouseDown(input);
		expect(screen.getAllByRole('option')).toHaveLength(4);
	});

	it("keeps the chosen person's second line under the field", () => {
		render(
			<OrisoPersonSelect
				label="Kolleg:in"
				options={PEOPLE}
				value="h2"
				onChange={() => undefined}
			/>
		);
		expect(screen.getByText('hugo.trail · Süd')).toBeTruthy();
	});
});
