// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vite-plus/test';
import {
	ModalContext,
	type TOverlay
} from '../../../globalState/context/ModalContext';
import { getPlatform } from '../utils/platform';
import { ChatMenuShortcutBinder } from './useChatMenuShortcuts';

afterEach(cleanup);

it('pauses the archive shortcut until the confirmation overlay closes', () => {
	const archive = vi.fn();
	const renderChat = (overlays: TOverlay[]) => (
		<ModalContext.Provider
			value={{
				overlays,
				setOverlays: vi.fn(),
				addOverlay: vi.fn(),
				removeOverlay: vi.fn()
			}}
		>
			<ChatMenuShortcutBinder handlers={{ archive }} enabled />
		</ModalContext.Provider>
	);
	const pressArchiveShortcut = () => {
		const mac = getPlatform() === 'mac';
		fireEvent.keyDown(window, {
			key: 'r',
			code: 'KeyR',
			altKey: true,
			ctrlKey: mac,
			shiftKey: !mac
		});
	};

	const { rerender } = render(renderChat([]));
	pressArchiveShortcut();
	expect(archive).toHaveBeenCalledTimes(1);

	rerender(
		renderChat([{ id: 'team-counselling-confirmation', name: undefined }])
	);
	pressArchiveShortcut();
	expect(archive).toHaveBeenCalledTimes(1);

	rerender(renderChat([]));
	pressArchiveShortcut();
	expect(archive).toHaveBeenCalledTimes(2);
});
