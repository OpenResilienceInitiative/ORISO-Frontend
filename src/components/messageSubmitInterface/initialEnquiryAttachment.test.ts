// @vitest-environment oriso-jsdom
import { describe, expect, it, vi } from 'vite-plus/test';
import { sendInitialEnquiryMatrixEvent } from './messageEncryptionMode';

// B3 (FE#2637 follow-up): an asker's first enquiry with a staged image sent
// only the text; the image stayed in the composer and was lost on logout.
describe('sendInitialEnquiryMatrixEvent', () => {
	it('sends the staged file with the text as its caption when the first message has an attachment', async () => {
		const file = new File(['png'], 'b3-image.png', { type: 'image/png' });
		const sendText = vi.fn();
		const sendFile = vi.fn().mockResolvedValue({ event_id: '$file' });

		const response = await sendInitialEnquiryMatrixEvent({
			message: 'Anfrage mit Bild',
			attachment: file,
			transactionId: 'txn-1',
			sendText,
			sendFile
		});

		expect(sendText).not.toHaveBeenCalled();
		expect(sendFile).toHaveBeenCalledWith(file, 'Anfrage mit Bild');
		expect(response).toEqual({ event_id: '$file' });
	});

	it('sends a file without caption when the first message is only an attachment', async () => {
		const file = new File(['png'], 'b3-image.png', { type: 'image/png' });
		const sendFile = vi.fn().mockResolvedValue({ event_id: '$file' });

		await sendInitialEnquiryMatrixEvent({
			message: '   ',
			attachment: file,
			transactionId: 'txn-1',
			sendText: vi.fn(),
			sendFile
		});

		expect(sendFile).toHaveBeenCalledWith(file, undefined);
	});

	it('keeps the text-only first message on its idempotent transaction', async () => {
		const sendText = vi.fn().mockResolvedValue({ event_id: '$text' });
		const sendFile = vi.fn();

		await sendInitialEnquiryMatrixEvent({
			message: 'Nur Text',
			attachment: null,
			transactionId: 'txn-1',
			sendText,
			sendFile
		});

		expect(sendFile).not.toHaveBeenCalled();
		expect(sendText).toHaveBeenCalledWith('Nur Text', 'txn-1');
	});
});
