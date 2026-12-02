import { afterEach } from 'vitest';
import { forgetReleasedAttachments } from '../components/message/releasedAttachments';

/**
 * W15: released attachments are remembered for the browser session. A test
 * that decrypts a file must not let the next test open it without the gate.
 */
afterEach(() => forgetReleasedAttachments());
