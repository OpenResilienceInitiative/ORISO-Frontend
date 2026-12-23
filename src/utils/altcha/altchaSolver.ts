/** ALTCHA v1 challenge, as UserService signs it (ORISO-Helm#99). */
export interface AltchaChallenge {
	algorithm: 'SHA-256';
	challenge: string;
	maxnumber: number;
	salt: string;
	signature: string;
}

const toHex = (buffer: ArrayBuffer): string =>
	Array.from(new Uint8Array(buffer), (byte) =>
		byte.toString(16).padStart(2, '0')
	).join('');

/**
 * The proof of work: finds the number whose SHA-256 together with the salt is
 * the challenge. Returns null when there is none up to `maxnumber`.
 */
export const findAltchaNumber = async ({
	challenge,
	maxnumber,
	salt
}: Pick<AltchaChallenge, 'challenge' | 'maxnumber' | 'salt'>): Promise<
	number | null
> => {
	const encoder = new TextEncoder();
	for (let number = 0; number <= maxnumber; number++) {
		const hash = await crypto.subtle.digest(
			'SHA-256',
			encoder.encode(salt + number)
		);
		if (toHex(hash) === challenge) return number;
	}
	return null;
};
