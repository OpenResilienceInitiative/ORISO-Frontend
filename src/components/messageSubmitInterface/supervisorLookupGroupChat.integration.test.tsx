// @vitest-environment jsdom
import * as React from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { MessageSubmitInterfaceComponent } from './messageSubmitInterfaceComponent';
import {
	buildMockActiveSession,
	buildMockGroupSession,
	ComposerStoryDecorator,
	mockComposerUserData
} from './__storybook__/composerStoryDecorator';
import { SessionTypeContext } from '../../globalState';
import { SESSION_LIST_TYPES } from '../session/sessionHelpers';
import en from '../../resources/i18n/en/common.json';

// Browser drawing is outside the supervision-lookup contract.
vi.hoisted(() => {
	Object.defineProperty(document, 'elementFromPoint', {
		configurable: true,
		value: () => null
	});
	Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
		configurable: true,
		value: () =>
			new Proxy(
				{},
				{
					get: (_target, key) =>
						key === 'measureText' ? () => ({ width: 0 }) : () => {}
				}
			)
	});
});

const supervisorLookup = vi.hoisted(() => vi.fn(async () => []));
vi.mock('../../api/apiGetSessionSupervisors', () => ({
	apiGetSessionSupervisors: supervisorLookup
}));
vi.mock('../../hooks/useE2EE', () => ({
	useE2EE: () => ({ ready: true, encryptRoom: async () => {} })
}));

const i18n = createInstance().use(initReactI18next);

function Composer({
	chat
}: {
	chat: ReturnType<typeof buildMockGroupSession>;
}) {
	return (
		<I18nextProvider i18n={i18n}>
			<MemoryRouter>
				<SessionTypeContext.Provider
					value={{
						type: SESSION_LIST_TYPES.MY_SESSION,
						path: '/sessions'
					}}
				>
					<ComposerStoryDecorator
						activeSession={chat}
						userData={mockComposerUserData}
					>
						<MessageSubmitInterfaceComponent
							autoFocusEditor={false}
							placeholder="Synthetic message"
						/>
					</ComposerStoryDecorator>
				</SessionTypeContext.Provider>
			</MemoryRouter>
		</I18nextProvider>
	);
}

beforeEach(async () => {
	supervisorLookup.mockClear();
	await i18n.init({
		lng: 'en',
		fallbackLng: false,
		resources: { en: { translation: en } }
	});
});
afterEach(() => cleanup());

describe('supervisor lookup in the composer (ADR-008 is per 1:1 case)', () => {
	it('asks with the session id of a 1:1 case', async () => {
		const oneToOne = buildMockActiveSession();
		render(<Composer chat={oneToOne} />);
		await waitFor(() =>
			expect(supervisorLookup).toHaveBeenCalledWith(oneToOne.item.id)
		);
	});

	it('never asks with a group chat id, which can name an unrelated case', async () => {
		const group = buildMockGroupSession();
		render(<Composer chat={group} />);
		await screen.findByRole('textbox');
		// Give every mount effect a chance to fire.
		await new Promise((resolve) => setTimeout(resolve, 300));
		expect(supervisorLookup).not.toHaveBeenCalled();
	});
});
