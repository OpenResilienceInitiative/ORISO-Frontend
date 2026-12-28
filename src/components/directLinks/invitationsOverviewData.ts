/**
 * #2252 "Termine & Direkteinladungen": the counsellor's direct links and
 * 1:1 appointments as the overview's two sections. An invitation with an
 * appointment is listed by its date; a 1:1 appointment that already has an
 * invitation appears once, with the invitation's link. An expired invitation
 * is listed on its own, for "Neuen Link senden".
 */
import type {
	SessionAppointment,
	SessionAppointmentKind
} from '../../api/apiSessionAppointments';
import type { DirectLink } from '../conversationCreate/directLink/directLink';
import type { UpcomingInvitation } from '../directInvitation/InvitationsOverview';

export const APPOINTMENT_ROW_PREFIX = 'appointment-';

const MEDIUM: Record<SessionAppointmentKind, UpcomingInvitation['medium']> = {
	CHAT: 'CHAT',
	PHONE: 'AUDIO',
	VIDEO: 'VIDEO',
	ONSITE: 'ONSITE'
};

/**
 * A Direkteinladung (#2252) has invitation-only access / knock settings, also
 * without an appointment; it is edited in the shared invitation dialog.
 */
export const isDirectInvitation = (link: DirectLink): boolean =>
	link.access !== undefined || link.knock !== undefined;

/** FE#2926: the links the calendar lists as "Links ohne Termin". */
export const linksWithoutAppointment = (
	links: readonly DirectLink[]
): DirectLink[] =>
	links.filter((link) => !link.appointment && !link.appointmentCancelled);

export const invitationRow = (link: DirectLink): UpcomingInvitation | null =>
	link.appointment
		? {
				id: link.id,
				name: link.name,
				url: link.url,
				medium: link.medium,
				start: new Date(link.appointment.start),
				end: new Date(link.appointment.end),
				...(link.access ? { access: link.access } : {}),
				...(link.knock !== undefined ? { knock: link.knock } : {}),
				...(link.expiresAt
					? { expiresAt: new Date(link.expiresAt) }
					: {})
			}
		: null;

export const overviewSections = (
	links: readonly DirectLink[],
	sessionAppointments: readonly SessionAppointment[],
	appointmentName: string
): {
	appointments: UpcomingInvitation[];
	expired: UpcomingInvitation[];
	links: DirectLink[];
} => {
	const withDate = links.filter((link) => link.appointment && !link.expired);
	const expired = links.filter((link) => link.appointment && link.expired);
	const bound = new Set(
		[...withDate, ...expired].map((link) => link.appointment!.id)
	);
	const oneToOne = sessionAppointments
		.filter(
			(appointment) =>
				appointment.status === 'SCHEDULED' && !bound.has(appointment.id)
		)
		.map((appointment): UpcomingInvitation => {
			const counterpart =
				appointment.counterpart?.displayName ||
				appointment.counterpart?.username;
			return {
				id: `${APPOINTMENT_ROW_PREFIX}${appointment.id}`,
				name: appointmentName,
				/* As on the conversation's timeline: one made before the
				   calendar names no kind and was a video call. */
				medium:
					(appointment.kind && MEDIUM[appointment.kind]) || 'VIDEO',
				start: new Date(appointment.startTime),
				end: new Date(appointment.endTime),
				...(counterpart ? { counterpart } : {})
			};
		});
	return {
		appointments: [
			...withDate
				.map(invitationRow)
				.filter((row): row is UpcomingInvitation => row !== null),
			...oneToOne
		],
		expired: expired
			.map(invitationRow)
			.filter((row): row is UpcomingInvitation => row !== null),
		links: links.filter((link) => !link.appointment)
	};
};
