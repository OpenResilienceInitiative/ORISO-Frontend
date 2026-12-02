/**
 * W15: encrypted attachments the person released (decrypted) in this browser
 * session. Only the attachment identity is kept — room, file and media URL —
 * never a key or plaintext, so a reopened room shows the file without asking
 * again. Memory only: a reload or logout asks once more.
 */
const releasedAttachments = new Set<string>();

export const isAttachmentReleased = (key?: string) =>
	key !== undefined && releasedAttachments.has(key);

export const rememberReleasedAttachment = (key?: string) => {
	if (key) releasedAttachments.add(key);
};

/** Forgets every released attachment (logout, tests). */
export const forgetReleasedAttachments = () => releasedAttachments.clear();
