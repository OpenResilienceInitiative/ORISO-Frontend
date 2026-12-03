// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { TopicSearchField } from './TopicSearchField';
import { buildTopicSearchIndex } from './topicSearchEngine';
import { buildTopicSearchDocuments } from './topicSearchDocuments';

const testI18n = { language: 'de' };

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string) => key,
		i18n: testI18n
	})
}));

const entries = [
	{ topicId: 1, title: 'Schulden', icon: '/debt.svg' },
	{ topicId: 2, title: 'Familie', icon: '/family.svg' },
	{ topicId: 3, title: 'Sucht', icon: '/addiction.svg' }
];
const index = buildTopicSearchIndex(
	buildTopicSearchDocuments([
		{ id: 1, key: 'debt', extraTitles: ['Schulden'] },
		{ id: 2, key: 'family', extraTitles: ['Familie'] },
		{ id: 3, key: 'addiction', extraTitles: ['Sucht'] }
	])
);

const renderField = (onChange = vi.fn(), value: number | null = null) =>
	render(
		<TopicSearchField
			id="t"
			label="Thema"
			entries={entries}
			index={index}
			value={value}
			onChange={onChange}
		/>
	);

afterEach(() => {
	cleanup();
	testI18n.language = 'de';
});

describe('TopicSearchField', () => {
	it.each(['de', 'de@informal'])(
		'lists every topic alphabetically before anything is typed in %s',
		(language) => {
			testI18n.language = language;
			renderField();
			fireEvent.mouseDown(screen.getByRole('combobox'));
			expect(
				screen.getAllByRole('option').map((o) => o.textContent)
			).toEqual(['Familie', 'Schulden', 'Sucht']);
		}
	);

	it('narrows the list by search and reports the picked topic', () => {
		const onChange = vi.fn();
		renderField(onChange);
		// A person types into a focused field; MUI resets an unfocused one.
		screen.getByRole('combobox').focus();
		fireEvent.change(screen.getByRole('combobox'), {
			target: { value: 'Schul' }
		});
		const options = screen.getAllByRole('option');
		expect(options[0].textContent).toContain('Schulden');
		fireEvent.click(options[0]);
		expect(onChange).toHaveBeenCalledWith(1);
	});

	it('shows the chosen topic with its icon', () => {
		renderField(vi.fn(), 2);
		expect((screen.getByRole('combobox') as HTMLInputElement).value).toBe(
			'Familie'
		);
		expect(screen.getByTestId('topic-search-field-icon')).toBeTruthy();
	});
});
