/**
 * Loading this small module is the trigger, not calling anything in it:
 * once its own chunk has arrived, webpack adds `<link rel="prefetch">` for
 * every chunk imported below with `webpackPrefetch` (#2774).
 *
 * The browser then downloads the app's code at the lowest priority while the
 * person types or enters their one-time code, and keeps it in its HTTP cache.
 * Nothing runs on the login page: the app starts in a new document after the
 * sign-in (#1402), which finds the files there instead of on the network.
 * Executing them here (`warmAppChunks`) would cost the login page main-thread
 * time during the sign-in animation and be repeated in the app document.
 */
export const prefetchedAppChunks = () => [
	import(/* webpackPrefetch: true */ './AuthenticatedApp'),
	import(/* webpackPrefetch: true */ '../session/SessionView'),
	import(/* webpackPrefetch: true */ '../enquiry/WriteEnquiry'),
	import(
		/* webpackPrefetch: true */ '../messageSubmitInterface/messageSubmitInterfaceComponent'
	),
	import(/* webpackPrefetch: true */ '../../services/matrixClientService'),
	import(/* webpackPrefetch: true */ '../../services/matrixLiveEventBridge')
];
