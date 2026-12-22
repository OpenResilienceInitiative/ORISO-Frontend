import { apiGetAltchaChallenge } from './apiGetAltchaChallenge';
import { solveAltchaChallenge } from '../utils/altcha/solveAltchaChallenge';

/** ORISO-Helm#99: the server wants a solved, unused challenge before it creates anything. */
export const isBotCheckFailure = (response: Response): boolean =>
	response.status === 400 &&
	response.headers.get('X-Reason') === 'BOT_CHECK_FAILED';

/** A second challenge covers one that expired on a slow phone or in the background. */
const BOT_CHECK_ATTEMPTS = 2;

/**
 * Sends a request the server may refuse until a proof of work is solved. It is
 * solved only when the server asks for it, so nothing extra happens while the
 * check is switched off.
 *
 * @param send rejects with the refused `Response`; called again with the
 *   solution
 */
export const withBotCheck = async <T>(
	send: (altcha?: string) => Promise<T>
): Promise<T> => {
	let altcha: string | undefined;
	for (let attempt = 0; ; attempt++) {
		try {
			return await send(altcha);
		} catch (error) {
			if (
				!(error instanceof Response) ||
				!isBotCheckFailure(error) ||
				attempt === BOT_CHECK_ATTEMPTS
			)
				throw error;
			const solution = await apiGetAltchaChallenge()
				.then(solveAltchaChallenge)
				.catch((): null => null);
			if (!solution) throw error;
			altcha = solution;
		}
	}
};
