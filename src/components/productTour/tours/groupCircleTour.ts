import { getConversationFormatAvailability } from '../../conversationCreate/formatAvailability';
import type { TourAvailabilityContext } from '../tourCatalogue';
import type { TourDefinition } from '../types';

type FormatTenant = Parameters<typeof getConversationFormatAvailability>[0];

/**
 * Version 2 (FE#2545): where the practice area is open the tour runs as a
 * practice flow (`practiceGroupCircleTour`) under this id and version, so the
 * Help list shows one status for both renderings. Version 3: the practice
 * flow also covers the Chat-Info (participants, invite link), "Bearbeiten"
 * and "Chat beenden", so it is offered again. Version 4: both deepenings
 * meet; the practice flow now also runs the full practice call stage (D3,
 * revised) between the start and "Chat beenden".
 */
export const GROUP_CIRCLE_TOUR_VERSION = 4;

/**
 * Tour event (`emitTourEvent`) of the circle settings screen: it opened for
 * a new circle. The practice flow waits for it after the topic was picked;
 * the screen has no route of its own to wait for.
 */
export const GROUP_CIRCLE_SETTINGS_OPENED = 'group-circle:settings-opened';

/**
 * Tour event (`emitTourEvent`) of the success dialog after a circle was
 * ended: the counsellor left it with "Zur Übersicht". The practice flow's
 * stop step waits for it, so the last step never opens behind that dialog.
 */
export const GROUP_CIRCLE_STOP_DIALOG_LEFT = 'group-circle:stop-dialog-left';

/**
 * The tour is offered exactly when the create flow offers the circle
 * format: `featureSelfHelpGroupsEnabled ?? featureGroupChatV2Enabled ===
 * true` (unset = OFF), refined by the counsellor's agencies. Agency
 * settings come from the fetched agency response when supplied by the host.
 * Without an agency response, the Träger's answer stands, as in
 * `getConversationFormatAvailability`.
 */
export const isGroupCircleTourAvailable = ({
	flags,
	userData,
	agencyFormats,
	agencyFormatsReady
}: TourAvailabilityContext): boolean =>
	agencyFormatsReady === false
		? false
		: getConversationFormatAvailability(
				{
					settings: (flags ??
						{}) as NonNullable<FormatTenant>['settings']
				},
				agencyFormats ??
					(userData?.agencies ?? []).map((agency) => ({
						id: agency.id,
						settings: agency.settings
					}))
			).circle;

/**
 * FE#2341: creating a Gesprächskreis, watch-only. The create button, the
 * circle card and its topic picker are optional: the picker screen is
 * skipped with a single format, phones get compact rows instead of cards,
 * and the create entry is hidden without any format. Everything after the
 * topic (language, co-moderators, sharing, waiting room, start) lives in
 * a wizard step without a URL or in a dialog, so one centred step covers it.
 */
export const consultantGroupCircleTour: TourDefinition = {
	id: 'consultant-group-circle',
	version: GROUP_CIRCLE_TOUR_VERSION,
	surface: 'frontend',
	audiences: ['consultant'],
	titleKey: 'tour.groupCircle.title',
	summaryKey: 'tour.groupCircle.summary',
	steps: [
		{
			id: 'intro',
			target: '',
			placement: 'center',
			titleKey: 'tour.groupCircle.step.intro.title',
			contentKey: 'tour.groupCircle.step.intro.intro'
		},
		{
			id: 'create',
			route: '/sessions/consultant/sessionView',
			target: 'groupchat-create-button',
			placement: 'bottom',
			optional: true,
			titleKey: 'tour.groupCircle.step.create.title',
			contentKey: 'tour.groupCircle.step.create.intro'
		},
		{
			id: 'format',
			route: '/sessions/consultant/sessionView/createGroupChat/',
			target: 'groupchat-format-circle',
			placement: 'auto',
			optional: true,
			titleKey: 'tour.groupCircle.step.format.title',
			contentKey: 'tour.groupCircle.step.format.intro'
		},
		{
			id: 'topic',
			target: 'groupchat-topic-picker',
			placement: 'auto',
			optional: true,
			titleKey: 'tour.groupCircle.step.topic.title',
			contentKey: 'tour.groupCircle.step.topic.intro'
		},
		{
			id: 'settings',
			target: '',
			placement: 'center',
			titleKey: 'tour.groupCircle.step.settings.title',
			contentKey: 'tour.groupCircle.step.settings.intro'
		},
		{
			id: 'done',
			target: '',
			placement: 'center',
			titleKey: 'tour.groupCircle.step.done.title',
			contentKey: 'tour.groupCircle.step.done.intro'
		}
	]
};
