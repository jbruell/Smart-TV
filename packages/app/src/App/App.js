import {Component, useState, useCallback, useEffect, useLayoutEffect, useMemo, lazy, Suspense, useRef} from 'react';
import {isKidsMode, blockedPanels, allowedPanel} from '../utils/kidsMode';
import {
	PIN_ACCEPTED, isSignInPinEnabled, markPinForgotten, refreshSignInPin, resetForgottenPin, signInPinMessage, takeForgottenPin,
	takeProvedSignIn, verifySignInPin
} from '../utils/signInPin';
import ThemeDecorator from '@enact/sandstone/ThemeDecorator';
import {Panels, Panel} from '@enact/sandstone/Panels';
import Spottable from '@enact/spotlight/Spottable';
import Spotlight from '@enact/spotlight';
import SpotlightContainerDecorator from '@enact/spotlight/SpotlightContainerDecorator';
import $L from '@enact/i18n/$L';

import ilib from 'ilib';

import {AuthProvider, useAuth} from '../context/AuthContext';
import {useSettings} from '../context/SettingsContext';
import * as connectionPool from '../services/connectionPool';
import * as jellyfinApi from '../services/jellyfinApi';
import {adoptLegacyBlockedRatings, loadParentalControls, parentalScopeKey, setParentalScope} from '../services/parentalControls';
import {libraryIdOf, seerrDetailStub} from '../utils/seerrTarget';
import {setTmdbThumbsAvailable} from '../utils/tmdbThumb';
import {configureIncompleteRecordings} from '../services/incompleteRecordings';
import serverLogger from '../services/serverLogger';
import * as remoteControl from '../services/remoteControl';
import {isBackKey, isExitKey, KEYS} from '../utils/keys';
import {drawsStage} from '../views/Details/stage/stageRules';
import {QUICK_LOOK_ID} from '../views/Details/quickLook/quickLookRules';
import {applyPerfTier} from '../utils/perfTier';
import {isLiveTvChannel, isLiveTvLibrary} from '../utils/liveTvLibrary';
import {OLED_TUNING} from '../utils/oledMode';
import {isTizen} from '../platform';
import {autoLoginOf} from '../fast/session';
import {initVideo, cleanupVideoElement, setupVisibilityHandler, setupPlatformLifecycle} from '../services/video';
import {activateApp, exitApp} from '../utils/appLifecycle';
import {SettingsProvider} from '../context/SettingsContext';
import {seedLanguagePreferences} from '../utils/languagePrefSeed';
import {shouldRun as shouldRunSetupWizard, beginRerun as beginSetupWizardRerun} from '../utils/setupWizardGate';
import {getActiveServer} from '../services/multiServerManager';
import {SeerrProvider, useSeerr} from '../context/SeerrContext';
import {AchievementsProvider, useAchievements} from '../context/AchievementsContext';
import {achievementIconPath} from '../views/Settings/achievements/achievementIcons';
import {threadIsPhoto} from '../utils/achievementsModel';
import {ServerMessagesProvider, useServerMessages} from '../context/ServerMessagesContext';
import {SyncPlayProvider, useSyncPlay} from '../context/SyncPlayContext';
import {useVersionCheck} from '../hooks/useVersionCheck';
import UpdateNotification from '../components/UpdateNotification';
import {ItemMenuProvider} from '../components/ItemContextMenu';
import SeerrNotificationToast from '../components/SeerrNotificationToast';
import ServerMessagesDialog from '../components/ServerMessagesDialog';
import NavBar from '../components/NavBar';
import Sidebar from '../components/Sidebar';
import AccountModal from '../components/AccountModal';
import ExitDialog from '../components/ExitDialog';
import LoadingSpinner from '../components/LoadingSpinner';
import Screensaver from '../components/Screensaver';
import SeasonalTheme from '../components/SeasonalTheme';
import RemoteHelp from '../components/RemoteHelp';
import NoConnection from '../components/NoConnection/NoConnection';
import SyncPlayDialog from '../components/SyncPlayDialog';
import PhotoViewer from '../components/PhotoViewer';
import ComicViewer from '../components/ComicViewer';
import EpubReader from '../components/EpubReader';
import PdfReader from '../components/PdfReader';
import AdminMessageDialog from '../components/AdminMessageDialog';
import {bookReader, isBookItem, supportsNewerBookFormats} from '../utils/books';
import SettingsPanel from '../components/SettingsPanel';
import ShuffleOverlay from '../components/ShuffleOverlay';
import SpottableInput from '../components/SpottableInput/SpottableInput';
import TVKeyboard from '../components/TVKeyboard/TVKeyboard';
import {isTvKeyboardVisible, closeTvKeyboard} from '../components/TVKeyboard/keyboardBus';
import useInactivityTimer from '../hooks/useInactivityTimer';
import useSignInPin from '../hooks/useSignInPin';
import {useThemeMusic} from '../hooks/useThemeMusic';
import {useAccessSchedule} from '../hooks/useAccessSchedule';
import {shiftedNow} from '../utils/clock';
import TimesUp from '../components/TimesUp/TimesUp';
import {buildThemeCssVars, resolveFocusBorderColor, toRgbTriplet} from '../theme/themeSpec';
import {applyThemeOverrides} from '../theme/themeOverrides';
import {resolveOverlayColor} from '../theme/overlayColors';
import Login from '../views/Login';
import Browse from '../views/Browse';
import {isGameLibrary, refreshGameLibraries, resolveGameLibraryId} from '../utils/gameLibrary';
import {afterHomeReady} from '../utils/homeReady';
import {setMusicPlaying} from '../utils/sharedVideoOwner';
import {
	channelStartAllowed, createRelaunchFilter, hubIsRoot, MERGE_WINDOW_MS, noteHubFailure, noteHubRendered, profileUnrestricted,
	readUnrestrictedMark, relaunchAction, saveUnrestrictedMark, youTubeAllowed
} from '../utils/tvHubRoot';
import {getBlockedRatings} from '../services/parentalControls';
import {isBlocked} from '../services/blockedContentGate';
import {useTVHubData, KickoffNotice} from '../services/tvHub';

const Details = lazy(() => import('../views/Details'));
const Library = lazy(() => import('../views/Library'));
const Search = lazy(() => import('../views/Search'));
const Settings = lazy(() => import('../views/Settings'));
const Player = lazy(() => import('../views/Player'));
const YouTubePlayer = lazy(() => import('../views/YouTubePlayer'));
const Favorites = lazy(() => import('../views/Favorites'));
const Genres = lazy(() => import('../views/Genres'));
const GenreBrowse = lazy(() => import('../views/GenreBrowse'));
const LiveTV = lazy(() => import('../views/LiveTV'));
const Recordings = lazy(() => import('../views/Recordings'));
const SeerrDiscover = lazy(() => import('../views/SeerrDiscover'));
const SeerrRequests = lazy(() => import('../views/SeerrRequests'));
const SeerrBrowse = lazy(() => import('../views/SeerrBrowse'));
const SeerrPerson = lazy(() => import('../views/SeerrPerson'));
const SeerrCollection = lazy(() => import('../views/SeerrCollection'));
const Games = lazy(() => import('../views/Games'));
const GameSystem = lazy(() => import('../views/GameSystem'));
const GameDetails = lazy(() => import('../views/GameDetails'));
const GamePlayer = lazy(() => import('../views/GamePlayer'));
const SetupWizard = lazy(() => import('../views/SetupWizard'));
const TVHub = lazy(() => import('../views/TVHub'));

import '../styles/perf-overrides.less';
import css from './App.module.less';

const MAX_HISTORY_LENGTH = 10;
const SpottableButton = Spottable('button');
const BOOK_READERS = {comic: ComicViewer, epub: EpubReader, pdf: PdfReader};

const isAudioItem = (item) => item?.MediaType === 'Audio' || item?.Type === 'Audio';

const normalizeSeerrSelection = (item) => {
	if (!item) return null;

	const normalizedType = item.mediaType || item.media_type || item.type || item.Type;
	const mediaType = normalizedType === 'movie' || normalizedType === 'Movie'
		? 'movie'
		: normalizedType === 'tv' || normalizedType === 'show' || normalizedType === 'Series' || normalizedType === 'Tv'
			? 'tv'
			: item.title
				? 'movie'
				: 'tv';

	const mediaId = item.mediaId || item.tmdbId || item.id || item.Id || item.media?.tmdbId || item.media?.id;
	// External rows key some titles by IMDb id alone, which the detail screen
	// resolves through a Seerr search.
	const imdbId = item.imdbId || null;
	if (mediaId == null && !imdbId) return null;

	const libraryId = item.libraryId || item._seerrLibraryId ||
		libraryIdOf(item.mediaInfo) || libraryIdOf(item.media);

	return {mediaId, mediaType, libraryId, imdbId, title: item.title || null};
};

// A render failure of the hub hands the root back to Home for the rest of the session. The flag
// lives in memory only, so every setting stays as the user set it.
class HubBoundary extends Component {
	constructor (props) {
		super(props);
		this.state = {failed: false};
	}
	static getDerivedStateFromError () {
		return {failed: true};
	}
	componentDidMount () {
		noteHubRendered();
	}
	componentDidCatch (error) {
		console.error('[TVHub] render failed, falling back to Home:', error);
		noteHubFailure();
		this.props.onFail();
	}
	render () {
		return this.state.failed ? null : this.props.children;
	}
}

// When the app started, for the relaunch filter's cold start window.
const COLD_START_AT = Date.now();

const SMART_HUB_MS = 10 * 60000;
// The app can mount many times in one start.
let smartHubUpdatedAt = 0;
let startTileRead = false;

const PanelLoader = () => (
	<div className={css.panelLoader}>
		<LoadingSpinner />
	</div>
);

// Home sits outside the panels so it can stay mounted under the other screens, with the same focus
// rules its panel gave it.
const HomeLayer = SpotlightContainerDecorator({enterTo: 'last-focused', continue5WayHold: true}, 'div');
const hiddenStyle = {display: 'none'};

// Whether `node` comes before Quick Look's layer in the page, which puts it on the panel under the drawer.
const underDrawer = (layer, node) => Boolean(layer && node && (layer.compareDocumentPosition(node) & document.DOCUMENT_POSITION_PRECEDING));

const PANELS = {
	LOGIN: 0,
	BROWSE: 1,
	DETAILS: 2,
	LIBRARY: 3,
	SEARCH: 4,
	SETTINGS: 5,
	PLAYER: 6,
	FAVORITES: 7,
	GENRES: 8,
	LIVETV: 9,
	SEERR_DISCOVER: 10,
	SEERR_REQUESTS: 11,
	GENRE_BROWSE: 12,
	RECORDINGS: 13,
	SEERR_BROWSE: 14,
	SEERR_PERSON: 15,
	ADD_SERVER: 16,
	ADD_USER: 17,
	GAMES: 18,
	GAME_DETAILS: 19,
	GAME_PLAYER: 20,
	SEERR_COLLECTION: 21,
	GAME_SYSTEM: 22,
	// The TV hub. It is a root and never enters the panel history.
	HUB: 23,
	// A shared YouTube link. It never enters the panel history.
	YOUTUBE: 24
};

const LIBRARY_NAMES = {'TV Shows': (library) => library.CollectionType === 'tvshows' && library.Name !== 'Anime'};
const findLibrary = (libraries, name) =>
	libraries.find((library) => library.Name === name) ||
	// The libraries of several servers carry the server's name.
	libraries.find((library) => library.Name?.startsWith(`${name} (`)) ||
	libraries.find((library) => LIBRARY_NAMES[name]?.(library));

// `launch` names the page to open once the app is ready, and `onExit` ends the app when that page was left. Both
// come from the fast start page. Without them the app starts at its own root and stays.
const AppContent = ({launch, onExit, ...props}) => {
	const {isAuthenticated, isLoading, logout, serverUrl, serverName, api, user, hasMultipleServers, accessToken, connectionState, revalidateSession, leaveSession, serverType, hubShell, retryHubShell, leaveHubShell, switchUser} = useAuth();
	const fromFastPages = Boolean(onExit) && launch?.type !== 'login';
	const {settings, activeTheme, syncOnLogin, updateSettings, loaded: settingsLoaded} = useSettings();
	const {streamNotification, dismissStreamNotification, pluginInfo} = useSeerr();
	const {pendingPopups, markPopupsRead} = useServerMessages();
	const themeMusic = useThemeMusic();
	const {openDialog: openSyncPlay, closeDialog: closeSyncPlay, isDialogOpen: syncPlayDialogOpen, playQueueUpdate: syncPlayQueueUpdate, isInGroup: isSyncPlayInGroup, setNewQueue: syncPlaySetNewQueue, getGroupPositionTicks: getSyncPlayPositionTicks} = useSyncPlay();
	const handledSyncPlayQueueRef = useRef(null);

	const [remoteMessage, setRemoteMessage] = useState(null);
	const clearRemoteMessage = useCallback(() => setRemoteMessage(null), []);
	const unifiedMode = settings.unifiedLibraryMode && hasMultipleServers;

	// Blocked ratings belong to whoever is signed in on this server.
	useEffect(() => {
		loadParentalControls();
		setParentalScope(parentalScopeKey(serverUrl, user?.Id));
	}, [serverUrl, user?.Id]);

	// The list used to be kept once for the whole TV. Whoever is signed in takes it, and the old
	// copy goes so the next account starts from its own.
	const legacyBlockedRatings = settings.blockedRatings;
	useEffect(() => {
		if (!settingsLoaded || !user?.Id || !Array.isArray(legacyBlockedRatings)) return undefined;
		let cancelled = false;
		loadParentalControls().then(() => {
			if (!cancelled && adoptLegacyBlockedRatings(legacyBlockedRatings)) {
				updateSettings({blockedRatings: undefined});
			}
		});
		return () => { cancelled = true; };
	}, [settingsLoaded, user?.Id, serverUrl, legacyBlockedRatings, updateSettings]);

	const [panelIndex, setPanelIndex] = useState(PANELS.LOGIN);
	// The root that Exit, a relaunch and every way home lead to: the TV hub when it is on and has not
	// failed this session, else Home. Read through the ref where a handler is older than the render.
	const [hubFailed, setHubFailed] = useState(false);
	// Exit, a relaunch and a return to the page give the hub a new token, which opens its menu with
	// the default focus. A plain Back keeps the token, so the hub keeps its focus.
	const [hubResetToken, setHubResetToken] = useState(0);
	// The YouTube launch in progress: `live` is the attempt that may still go on, 0 once cancelled.
	// `hidden` notes that the page hid during it, as it does when YouTube comes to the front.
	const youTubeRef = useRef({seq: 0, live: 0, hidden: false});
	const hubRoot = hubIsRoot(settings, hubFailed);
	const rootPanel = hubRoot ? PANELS.HUB : PANELS.BROWSE;
	const rootPanelRef = useRef(rootPanel);
	rootPanelRef.current = rootPanel;
	const panelIndexRef = useRef(panelIndex);
	panelIndexRef.current = panelIndex;

	// Banners for badges the user just unlocked, shown in turn so they dont stack. The plugin's
	// grouping setting decides between one banner for the lot and one each.
	const {unlocks, clearUnlocks, incomingMessages, shownIncomingMessage} = useAchievements();
	const [badgeToasts, setBadgeToasts] = useState([]);
	const showNextBadgeToast = useCallback(() => setBadgeToasts((queue) => queue.slice(1)), []);
	useEffect(() => {
		if (!unlocks) return;
		clearUnlocks();
		if (unlocks.muteDuringPlayback && panelIndex === PANELS.PLAYER) return;
		const {badges} = unlocks;
		if (unlocks.grouped && badges.length > 1) {
			const top = badges.reduce((best, badge) => (badge.score > best.score ? badge : best));
			const names = badges.slice(0, 3).map((badge) => badge.title).join(', ');
			const more = badges.length - 3;
			setBadgeToasts((queue) => [...queue, {
				key: unlocks.key,
				title: $L('{count} achievements unlocked').replace('{count}', String(badges.length)),
				body: more > 0 ? `${names} ${$L('+{count} more').replace('{count}', String(more))}` : names,
				icon: achievementIconPath(top.icon)
			}]);
			return;
		}
		setBadgeToasts((queue) => [...queue, ...badges.map((badge, index) => ({
			key: `${unlocks.key}-${index}`,
			title: $L('Achievement unlocked'),
			body: badge.title,
			icon: achievementIconPath(badge.icon)
		}))]);
	}, [unlocks, clearUnlocks, panelIndex]);

	// A banner for a chat that got a message from someone else, one at a time. Held back over
	// a film when the mute setting says so, which is on unless the viewer turned it off.
	const incomingThread = incomingMessages[0] || null;
	const muteChat = settings.muteChatBannersDuringPlayback !== false && panelIndex === PANELS.PLAYER;
	useEffect(() => {
		if (incomingThread && muteChat) shownIncomingMessage();
	}, [incomingThread, muteChat, shownIncomingMessage]);
	const chatToast = incomingThread && !muteChat ? {
		key: `${incomingThread.conversationId}-${incomingThread.lastAt ? incomingThread.lastAt.getTime() : incomingThread.unreadCount}`,
		title: $L('New message from {name}').replace('{name}', incomingThread.name),
		body: threadIsPhoto(incomingThread) ? $L('Photo') : incomingThread.lastMessage,
		icon: achievementIconPath('forum')
	} : null;
	const [selectedItem, setSelectedItem] = useState(null);
	const [selectedLibrary, setSelectedLibrary] = useState(null);
	const [selectedGameLibrary, setSelectedGameLibrary] = useState(null);
	const [selectedGameSystem, setSelectedGameSystem] = useState(null);
	const [selectedGame, setSelectedGame] = useState(null);
	const [gameStartFresh, setGameStartFresh] = useState(false);
	const [selectedGenre, setSelectedGenre] = useState(null);
	const [genreFilter, setGenreFilter] = useState(null);
	const [studioFilter, setStudioFilter] = useState(null);
	const [playingItem, setPlayingItem] = useState(null);
	const [playbackOptions, setPlaybackOptions] = useState(null);
	const [isResume, setIsResume] = useState(false);
	const [isPlayerPaused, setIsPlayerPaused] = useState(false);
	// Backing out of the music player keeps the same player playing, drawn hidden behind the screens.
	const [musicInBackground, setMusicInBackground] = useState(false);
	const backgroundMusic = musicInBackground && Boolean(playingItem) && panelIndex !== PANELS.PLAYER;
	const navMusic = useMemo(
		() => (backgroundMusic ? {item: playingItem, paused: isPlayerPaused} : null),
		[backgroundMusic, playingItem, isPlayerPaused]
	);
	// A layout effect, so Home's trailers see it before their own effects decide to start.
	useLayoutEffect(() => setMusicPlaying(backgroundMusic), [backgroundMusic]);
	// A change of signed in user that didn't stop the music first, like an added account or an
	// expired session, stops it here. So does opening sign in, which has no mini player to stop it.
	const musicUserRef = useRef(null);
	useEffect(() => {
		const signingIn = panelIndex === PANELS.LOGIN || panelIndex === PANELS.ADD_SERVER || panelIndex === PANELS.ADD_USER;
		if (!backgroundMusic) musicUserRef.current = user?.Id;
		else if (signingIn || user?.Id !== musicUserRef.current) remoteControl.runPlayerCommand('stop');
	}, [backgroundMusic, user?.Id, panelIndex]);
	const [trailerPreviewActive, setTrailerPreviewActive] = useState(false);
	const [trailerHidesChrome, setTrailerHidesChrome] = useState(false);
	// Stage hides the toolbar along the top once its page scrolls down.
	const [detailsHidesNavbar, setDetailsHidesNavbar] = useState(false);
	const [panelHistory, setPanelHistory] = useState([]);
	const [seerrBrowse, setSeerrBrowse] = useState(null);
	const [seerrPerson, setSeerrPerson] = useState(null);
	const [authChecked, setAuthChecked] = useState(false);
	const [libraries, setLibraries] = useState([]);
	const [showAccountModal, setShowAccountModal] = useState(false);
	const [showServerMessages, setShowServerMessages] = useState(false);
	const serverMessagesBackRef = useRef(null);
	const [showExitDialog, setShowExitDialog] = useState(false);
	const [showSettingsPanel, setShowSettingsPanel] = useState(false);
	// The screen the settings panel opens on when something other than the gear opened it.
	const [settingsInitialView, setSettingsInitialView] = useState(null);
	const [showShuffleOverlay, setShowShuffleOverlay] = useState(false);
	const [shuffleOriginSpotlightId, setShuffleOriginSpotlightId] = useState('navbar-shuffle');
	const [pinCodeInput, setPinCodeInput] = useState('');
	const [pinCodeError, setPinCodeError] = useState('');
	// Each sign in, switch of account and return to the app is a new check, and the gate stays up
	// until that check has passed.
	const [pinCheckCount, setPinCheckCount] = useState(0);
	const [pinPassed, setPinPassed] = useState(null);
	const [pinChecked, setPinChecked] = useState(null);
	const [pinVerifying, setPinVerifying] = useState(false);
	// Whether the check under way follows a sign in with the account's password or Quick Connect,
	// which lets Forgot PIN clear the PIN, and whether Forgot PIN is what sent the viewer to sign in.
	const pinProofRef = useRef({session: null, proved: false, forgotten: false});
	// Signing out ends the check, so signing back in to the same account starts a new one.
	useEffect(() => {
		if (!isAuthenticated) setPinCheckCount((count) => count + 1);
	}, [isAuthenticated]);
	const [setupWizardActive, setSetupWizardActive] = useState(false);
	const [setupWizardChecked, setSetupWizardChecked] = useState(false);
	const setupWizardBackRef = useRef(null);
	const cleanupHandlersRef = useRef(null);
	const backHandlerRef = useRef(null);
	const itemMenuBackRef = useRef(null);
	// Counts shared links, to drop one a newer link replaced and a Play that loaded too slowly.
	const youTubeLinkRef = useRef(0);
	const detailsItemStackRef = useRef([]);
	// Play from a card's menu opens the item's screen, which starts it once it knows what to play.
	const [detailsAutoPlay, setDetailsAutoPlay] = useState(false);
	// The title Quick Look shows in a drawer over the panel it opened on: {item, autoPlay, panel,
	// previous}, where previous is a drawer it opened over. The ref is read where a press has to see
	// a change made earlier in the same press.
	const [quickLook, setQuickLook] = useState(null);
	const quickLookRef = useRef(null);
	quickLookRef.current = quickLook;
	const quickLookBackRef = useRef(null);
	const quickLookLayerRef = useRef(null);
	// Where focus goes back to when the drawer closes.
	const quickLookReturnRef = useRef(null);
	// A Smart Hub tile that opened the app, held until there's someone signed in to open it for.
	const [deepLink, setDeepLink] = useState(null);
	const [seerrCollection, setSeerrCollection] = useState(null);
	const prevUserIdRef = useRef(null);
	const [photoViewerItem, setPhotoViewerItem] = useState(null);
	const [photoViewerItems, setPhotoViewerItems] = useState([]);
	const [reading, setReading] = useState(null);
	const BookReader = reading ? BOOK_READERS[reading.reader.kind] : null;
	const [unreadableBook, setUnreadableBook] = useState(null);
	const {updateInfo, formattedNotes, dismiss: dismissUpdate} = useVersionCheck(
		// Not over a page that was opened from outside, which is most often the player.
		isAuthenticated && settings.updateNotificationsEnabled !== false && (!onExit || launch?.type === 'now') ? 3000 : null
	);
	const {userId, record: signInPin, account: pinAccount, latest: latestSignInPin, save: saveSignInPin} = useSignInPin();
	const pinSession = isAuthenticated && userId ? `${userId}:${pinCheckCount}` : null;
	const pinPending = Boolean(pinSession) && pinPassed !== pinSession;
	const isPinGateActive = pinPending && isSignInPinEnabled(signInPin);
	// Until the server has said whether the account has a PIN, nothing behind the gate shows.
	const isPinChecking = pinPending && !isPinGateActive && pinChecked !== pinSession;
	const screensaverTimeout = Number(settings.screensaverTimeout || 90);
	const screensaverEnabled = Boolean(
		settings.screensaverEnabled &&
		isAuthenticated &&
		panelIndex !== PANELS.LOGIN &&
		// The hub has its own gallery and idle rules.
		panelIndex !== PANELS.HUB &&
		(panelIndex !== PANELS.PLAYER || isPlayerPaused) &&
		// Emulator input bypasses Spotlight (paused during gameplay), so inactivity never resets.
		panelIndex !== PANELS.GAME_PLAYER &&
		panelIndex !== PANELS.YOUTUBE &&
		// A media bar trailer plays without any key presses to reset the timer.
		!trailerPreviewActive &&
		!showExitDialog &&
		!showShuffleOverlay &&
		!showSettingsPanel &&
		!showAccountModal &&
		!showServerMessages &&
		!photoViewerItem &&
		!reading
	);
	const {isInactive: showScreensaver, dismiss: dismissScreensaver, wake: wakeScreensaver} = useInactivityTimer(screensaverTimeout, screensaverEnabled);

	useEffect(() => {
		window.dispatchEvent(new CustomEvent('moonfin:screensaver', {detail: {active: showScreensaver}}));
	}, [showScreensaver]);

	useEffect(() => {
		const handleTrailerPreview = (e) => {
			setTrailerPreviewActive(!!e.detail?.active);
			setTrailerHidesChrome(!!e.detail?.hidesChrome);
		};
		window.addEventListener('moonfin:trailerPreview', handleTrailerPreview);
		return () => window.removeEventListener('moonfin:trailerPreview', handleTrailerPreview);
	}, []);

	useEffect(() => {
		const handleDetailsChrome = (e) => setDetailsHidesNavbar(!!e.detail?.hidden);
		window.addEventListener('moonfin:detailsChrome', handleDetailsChrome);
		return () => window.removeEventListener('moonfin:detailsChrome', handleDetailsChrome);
	}, []);

	// The logging switches used to reach the logger only from the settings toggle, so
	// turning one on and restarting the TV left it doing nothing until Settings was opened
	// again. Following the settings here is what makes them survive a restart.
	useEffect(() => {
		serverLogger.init({
			getAuth: () => ({
				serverUrl: jellyfinApi.getServerUrl(),
				accessToken: jellyfinApi.getApiKey(),
				serverType: jellyfinApi.getServerType(),
				authHeader: jellyfinApi.getAuthHeader()
			})
		});
	}, []);

	useEffect(() => {
		serverLogger.setClientLogSupported(pluginInfo?.clientLogSupported === true);
	}, [pluginInfo]);

	useEffect(() => {
		configureIncompleteRecordings({
			supported: !!settings.useMoonfinPlugin && pluginInfo?.incompleteRecordingsSupported === true,
			extended: pluginInfo?.extendedCompleteShowingsSupported === true,
			canManage: user?.Policy?.EnableLiveTvManagement === true
		});
	}, [pluginInfo, settings.useMoonfinPlugin, user]);

	// The cards read this without the Seerr context, so a title the server doesn't hold
	// can grow into the plugin's titled thumb.
	useEffect(() => {
		setTmdbThumbsAvailable(!!settings.useMoonfinPlugin &&
			pluginInfo?.tmdbAvailable === true &&
			pluginInfo?.tmdbThumbsSupported === true);
	}, [pluginInfo, settings.useMoonfinPlugin]);

	useEffect(() => {
		serverLogger.setEnabled(settings.serverLogging === true);
	}, [settings.serverLogging]);

	useEffect(() => {
		serverLogger.setRecording(settings.diagnosticLoggingEnabled === true);
	}, [settings.diagnosticLoggingEnabled]);

	// A TV that never saw the account's PIN learns of it here, and one an administrator removed stops
	// being asked for.
	useEffect(() => {
		setPinCodeInput('');
		setPinCodeError('');
		if (!pinSession) return undefined;
		if (pinProofRef.current.session !== pinSession) {
			const proved = takeProvedSignIn(pinAccount?.serverUrl, userId);
			const forgotten = takeForgottenPin(pinAccount?.serverUrl, userId);
			pinProofRef.current = {session: pinSession, proved, forgotten: forgotten && proved};
		}
		let cancelled = false;
		const before = latestSignInPin();
		refreshSignInPin(before, pinAccount).then(async (next) => {
			if (cancelled) return;
			if (next !== before) saveSignInPin(next);
			if (isSignInPinEnabled(next) && pinProofRef.current.forgotten) {
				pinProofRef.current.forgotten = false;
				const outcome = await resetForgottenPin(next, pinAccount, userId);
				if (cancelled) return;
				if (outcome.record) {
					saveSignInPin(outcome.record);
					setPinPassed(pinSession);
				} else {
					setPinCodeError(outcome.refused);
				}
			} else if (!isSignInPinEnabled(next)) {
				setPinPassed(pinSession);
			}
			setPinChecked(pinSession);
		});
		return () => { cancelled = true; };
	}, [pinSession, pinAccount, userId, latestSignInPin, saveSignInPin]);

	useEffect(() => {
		if (isAuthenticated && serverUrl && accessToken) {
			syncOnLogin(serverUrl, accessToken).catch((err) => {
				console.warn('[App] Initial settings sync failed:', err.message);
			});
		}
	}, [isAuthenticated, serverUrl, accessToken, syncOnLogin]);

	// The setup wizard asks its questions once per server and user, so this
	// only flips the flag for a pair that has never finished it. A server that
	// cant be reached cant serve the previews or resolve the settings the
	// wizard would otherwise overwrite, so that launch leaves the flag alone
	// and a later one, on a better network, still gets the chance.
	useEffect(() => {
		if (!isAuthenticated) {
			setSetupWizardActive(false);
			return undefined;
		}
		if (!settingsLoaded || !user?.Id) return undefined;
		if (connectionState === 'disconnected') {
			setSetupWizardChecked(true);
			return undefined;
		}
		let cancelled = false;
		(async () => {
			const activeServer = await getActiveServer().catch(() => null);
			const run = await shouldRunSetupWizard(activeServer?.id, serverUrl, user.Id);
			if (cancelled) return;
			if (run) setSetupWizardActive(true);
			setSetupWizardChecked(true);
		})();
		return () => {
			cancelled = true;
		};
	}, [isAuthenticated, settingsLoaded, user?.Id, serverUrl, connectionState]);

	useEffect(() => {
		if (!isAuthenticated || !user?.Configuration) return;
		const seeded = seedLanguagePreferences(settings, user.Configuration, settings.uiLanguage, window.navigator?.language);
		if (Object.keys(seeded).length > 0) updateSettings(seeded);
	}, [isAuthenticated, user, settings, updateSettings]);

	useEffect(() => {
		if (!isPinGateActive) return;
		const timer = setTimeout(() => {
			Spotlight.focus('[data-spotlight-id="app-pin-input"]');
		}, 100);
		return () => clearTimeout(timer);
	}, [isPinGateActive]);

	const fetchLibraries = useCallback(async () => {
		if (isAuthenticated && api && user) {
			try {
				let libs;
				if (unifiedMode) {
					libs = await connectionPool.getLibrariesFromAllServers();
					libs = libs.map(lib => ({
						...lib,
						Name: `${lib.Name} (${lib._serverName})`
					}));
				} else {
					const result = await api.getLibraries();
					libs = result.Items || [];
				}
				setLibraries(libs);
				// Warm the plugin's game library list so selecting a tile can tell a game
				// library from a normal one without waiting on a request.
				afterHomeReady().then(refreshGameLibraries);
			} catch (err) {
				console.error('Failed to fetch libraries:', err);
			}
		} else {
			setLibraries([]);
		}
	}, [isAuthenticated, api, user, unifiedMode]);

	useEffect(() => {
		fetchLibraries();
	}, [fetchLibraries]);

	useEffect(() => {
		const root = document.documentElement;
		const vars = buildThemeCssVars(activeTheme);
		for (let index = 0; index < 16; index += 1) {
			const navVarName = `--theme-nav-color-${index + 1}`;
			if (!Object.prototype.hasOwnProperty.call(vars, navVarName)) {
				root.style.removeProperty(navVarName);
			}
		}
		for (const [key, value] of Object.entries(vars)) {
			root.style.setProperty(key, value);
		}
		if (activeTheme?.id) {
			root.setAttribute('data-theme-id', activeTheme.id);
		}
	}, [activeTheme]);

	// The custom properties above only reach the newer engines. The injected
	// stylesheet carries the same theme as literal colors for everything older.
	useEffect(() => {
		applyThemeOverrides(activeTheme, {
			focusBorderColor: settings.focusBorderColor,
			mediaBarOverlayColor: settings.mediaBarOverlayColor,
			mediaBarOverlayOpacity: settings.mediaBarOverlayOpacity
		});
	}, [activeTheme, settings.focusBorderColor, settings.mediaBarOverlayColor, settings.mediaBarOverlayOpacity]);

	useEffect(() => {
		applyPerfTier(settings.performanceMode === 'auto' ? null : settings.performanceMode);
	}, [settings.performanceMode]);

	// The surfaces are crushed on the theme itself, so all this has to do is tell
	// the stylesheet which artwork boost to draw with.
	useEffect(() => {
		const root = document.documentElement;
		if (OLED_TUNING[settings.oledMode]) root.setAttribute('data-oled', settings.oledMode);
		else root.removeAttribute('data-oled');
	}, [settings.oledMode]);

	useEffect(() => {
		const root = document.documentElement;
		root.style.setProperty('--theme-focus-border-color', resolveFocusBorderColor(activeTheme, settings.focusBorderColor));
		root.style.setProperty('--theme-navbar-color-rgb', toRgbTriplet(resolveOverlayColor(settings.navbarColor)));
	}, [activeTheme, settings.focusBorderColor, settings.navbarColor]);

	useEffect(() => {
		const scale = settings.uiScale || 1.0;
		if (typeof document === 'undefined' || typeof window === 'undefined') return;
		const html = document.documentElement;
		const previousInlineFontSize = html.style.fontSize || '';

		if (scale === 1.0) {
			if (previousInlineFontSize) {
				html.style.fontSize = previousInlineFontSize;
			} else {
				html.style.removeProperty('font-size');
			}
			return;
		}

		const computed = window.getComputedStyle(html).fontSize;
		const basePx = Number.parseFloat(computed);
		const safeBasePx = Number.isFinite(basePx) && basePx > 0 ? basePx : 24;
		const targetPx = Math.round(safeBasePx * scale * 10) / 10;

		const applyScale = () => {
			const current = Number.parseFloat(html.style.fontSize);
			if (Number.isFinite(current) && Math.abs(current - targetPx) < 0.1) return;
			html.style.fontSize = `${targetPx}px`;
		};

		applyScale();

		const observer = new window.MutationObserver(() => applyScale());
		observer.observe(html, {attributes: true, attributeFilter: ['style', 'class']});

		window.addEventListener('resize', applyScale);
		return () => {
			observer.disconnect();
			window.removeEventListener('resize', applyScale);
			if (previousInlineFontSize) {
				html.style.fontSize = previousInlineFontSize;
			} else {
				html.style.removeProperty('font-size');
			}
		};
	}, [settings.uiScale]);

	const THEME_MUSIC_TYPES = ['Movie', 'Series', 'Season', 'Episode'];

	useEffect(() => {
		if (panelIndex === PANELS.DETAILS && selectedItem && THEME_MUSIC_TYPES.includes(selectedItem.Type) && !backgroundMusic) {
			themeMusic.playThemeMusic(selectedItem.SeriesId || selectedItem.Id);
		} else if (panelIndex === PANELS.PLAYER) {
			themeMusic.stopThemeMusicImmediate();
		} else if (panelIndex !== PANELS.DETAILS) {
			themeMusic.cancelDelayed();
			themeMusic.stopThemeMusic();
		}
	}, [panelIndex, selectedItem?.Id, backgroundMusic]); // eslint-disable-line react-hooks/exhaustive-deps

	// The hardware decoder stays claimed until these are torn down.
	const releaseVideoElements = useCallback(() => {
		const videoElements = document.querySelectorAll('video');
		videoElements.forEach(video => {
			cleanupVideoElement(video);
		});
	}, []);

	// A user outside the hours their account allows can't do anything on the server, so the
	// app says so and stops what is playing. The check is run again whenever the app comes back.
	const recheckAccessRef = useRef(null);
	const {blocked: timesUp, nextAccess, recheck: recheckAccess} = useAccessSchedule({
		userId: isAuthenticated ? user?.Id : null,
		enabled: serverType !== 'emby',
		fetchUser: () => api.getUserConfiguration(),
		// The user's own record honors the schedule, so a 403 there is the server turning them away.
		serverRefuses: () => api.getCurrentUser().then(() => false, (err) => (err?.status === 403 ? true : null)),
		getNow: () => shiftedNow(settings.timeOffsetHours),
		onBlocked: () => {
			releaseVideoElements();
			setPlayingItem(null);
			setPlaybackOptions(null);
			setIsResume(false);
			setIsPlayerPaused(false);
			setPanelHistory([]);
			setPanelIndex(rootPanelRef.current);
			themeMusic.stopThemeMusicImmediate();
		}
	});
	recheckAccessRef.current = recheckAccess;
	const timesUpRef = useRef(false);
	timesUpRef.current = timesUp;

	// Every start of a TV channel asks here, whoever starts it: a home row, search, the guide, a
	// server play command or a kickoff notice. Kids mode and an open gate refuse it.
	const channelGuardRef = useRef(null);
	channelGuardRef.current = {
		kidsMode: isKidsMode(settings),
		gateActive: !isAuthenticated || pinPending || timesUp || setupWizardActive
	};
	const channelAllowed = useCallback(() => channelStartAllowed(channelGuardRef.current), []);

	// What was refused while the hours were closed is allowed again once they open.
	useEffect(() => {
		if (!timesUp) jellyfinApi.clearAccessDenied();
	}, [timesUp]);

	// An administrator can end the hours while someone is watching. Every request is refused from
	// then on, so a refusal is the cue to look, not more than every few seconds.
	useEffect(() => {
		let last = 0;
		return jellyfinApi.onForbidden(() => {
			// While blocked every request is refused, the check's own question included.
			if (timesUpRef.current) return;
			const now = Date.now();
			if (now - last < 5000) return;
			last = now;
			recheckAccessRef.current?.();
		});
	}, []);

	// Belongs to leaving and nowhere else. Dropping the handlers on any other path costs
	// the app the listener it is reopened through, and webOS has no other way back in.
	const relaunchStepsRef = useRef(null);
	const performAppCleanup = useCallback(() => {
		cleanupHandlersRef.current?.();
		cleanupHandlersRef.current = null;
		releaseVideoElements();
	}, [releaseVideoElements]);

	useEffect(() => {
		if (typeof window === 'undefined') return;

		// Handle app being closed/hidden (beforeunload, pagehide)
		const handleBeforeUnload = () => {
			performAppCleanup();
		};

		const handlePageHide = (event) => {
			if (!event.persisted) {
				performAppCleanup();
			}
		};

		const handleVisibilityHidden = () => {
			const videoElements = document.querySelectorAll('video');
			videoElements.forEach(video => {
				if (!video.paused) {
					video.pause();
				}
			});
		};

		const handleVisibilityVisible = () => {
			recheckAccessRef.current?.();
			revalidateSession();
		};

		const handleRelaunch = () => {
			// The app is held in the background until it activates, so a throw on the way
			// there must not be allowed to skip it.
			try {
				releaseVideoElements();
				setPlayingItem(null);
				setPanelHistory([]);
				setPinCheckCount((count) => count + 1);
				setHubResetToken((token) => token + 1);
				if (isAuthenticated) {
					setPanelIndex(rootPanelRef.current);
				}
				recheckAccessRef.current?.();
			} finally {
				activateApp();
			}
		};

		relaunchStepsRef.current = handleRelaunch;
		window.addEventListener('beforeunload', handleBeforeUnload);
		window.addEventListener('pagehide', handlePageHide);

		// Put on without waiting for the video module, since the app is reopened through it.
		const removeLifecycleHandler = setupPlatformLifecycle(handleRelaunch);

		let removeVisibilityHandler;
		let cancelled = false;

		initVideo().then(() => {
			if (cancelled) return;
			removeVisibilityHandler = setupVisibilityHandler(handleVisibilityHidden, handleVisibilityVisible);
		}).catch(() => {});

		cleanupHandlersRef.current = () => {
			window.removeEventListener('beforeunload', handleBeforeUnload);
			window.removeEventListener('pagehide', handlePageHide);
			removeVisibilityHandler?.();
			removeLifecycleHandler?.();
		};

		return () => {
			cancelled = true;
			if (cleanupHandlersRef.current) {
				cleanupHandlersRef.current();
			}
		};
	}, [isAuthenticated, performAppCleanup, releaseVideoElements, revalidateSession]);

	useEffect(() => {
		if (!isAuthenticated || !user?.Id) {
			prevUserIdRef.current = null;
			return;
		}

		if (user.Id !== prevUserIdRef.current) {
			prevUserIdRef.current = user.Id;
			setPanelHistory([]);
			setPanelIndex(rootPanelRef.current);
		}
	}, [user?.Id, isAuthenticated]);


	// The fast pages are signed in already, also when the settings ask for a sign-in at each start.
	const [resuming, setResuming] = useState(fromFastPages);
	useEffect(() => {
		if (!resuming || isLoading || !settingsLoaded) return;
		if (isAuthenticated || autoLoginOf(settings) !== 'disabled') {
			setResuming(false);
			return;
		}
		getActiveServer()
			.then((account) => account && switchUser(account.serverId, account.userId))
			.catch(() => {})
			.then(() => setResuming(false));
	}, [resuming, isLoading, settingsLoaded]); // eslint-disable-line react-hooks/exhaustive-deps

	useEffect(() => {
		if (!isLoading && !authChecked && !resuming) {
			setAuthChecked(true);
			// A cold start with an unreachable server opens the hub's shell instead of sign-in.
			if (isAuthenticated || hubShell) {
				setPanelIndex(rootPanelRef.current);
			}
		}
	}, [isLoading, isAuthenticated, authChecked, hubShell, resuming]);

	// Home mounts at its first visit while the hub is the root, so it does not load its rows unseen.
	const [browseSeen, setBrowseSeen] = useState(false);
	useEffect(() => {
		if (panelIndex === PANELS.BROWSE) setBrowseSeen(true);
	}, [panelIndex]);

	const kidsBlockedPanels = useMemo(() => blockedPanels(PANELS), []);

	const showPanel = useCallback((panel) => {
		setPanelIndex(isKidsMode(settings)
			? allowedPanel(panel, kidsBlockedPanels, rootPanel)
			: panel);
	}, [settings, kidsBlockedPanels, rootPanel]);

	const navigateTo = useCallback((panel, addToHistory = true) => {
		// A Quick Look drawer open over this panel comes back with it, without starting play again.
		const drawer = quickLookRef.current;
		if (addToHistory && panelIndex !== PANELS.LOGIN && panelIndex !== PANELS.HUB && panelIndex !== PANELS.YOUTUBE) {
			const entry = drawer ? {panel: panelIndex, quickLook: {...drawer, autoPlay: false}} : panelIndex;
			setPanelHistory(prev => {
				const newHistory = [...prev, entry];
				if (newHistory.length > MAX_HISTORY_LENGTH) {
					return newHistory.slice(-MAX_HISTORY_LENGTH);
				}
				return newHistory;
			});
		}
		quickLookRef.current = null;
		setQuickLook(null);
		showPanel(panel);
	}, [panelIndex, showPanel]);

	const handleBack = useCallback(() => {
		detailsItemStackRef.current = [];
		if (panelIndex === PANELS.ADD_SERVER || panelIndex === PANELS.ADD_USER) {
			setPanelHistory([]);
			setPanelIndex(PANELS.SETTINGS);
			return;
		}
		if (panelHistory.length > 0) {
			const prevPanel = panelHistory[panelHistory.length - 1];
			setPanelHistory(prev => prev.slice(0, -1));
			setPanelIndex(prevPanel.quickLook ? prevPanel.panel : prevPanel);
			setQuickLook(prevPanel.quickLook || null);
		} else if (panelIndex !== PANELS.LOGIN && panelIndex !== rootPanel) {
			// Any panel that is not the root goes to it, Home included while the hub is the root.
			setPanelIndex(rootPanel);
		}
	}, [panelHistory, panelIndex, rootPanel]);

	const quickLookShown = Boolean(quickLook) && quickLook.panel === panelIndex;

	// A drawer belongs to the panel it opened over, so any other way off that panel closes it.
	useEffect(() => {
		if (quickLook && quickLook.panel !== panelIndex) setQuickLook(null);
	}, [quickLook, panelIndex]);

	// Back closes the drawer, back to one it was opened over or to the card that opened it.
	const closeQuickLook = useCallback(() => {
		const next = quickLookRef.current?.previous || null;
		quickLookRef.current = next;
		setQuickLook(next);
		const target = quickLookReturnRef.current;
		if (next || !target) return;
		window.requestAnimationFrame(() => {
			if (document.body.contains(target)) Spotlight.focus(target);
		});
	}, []);

	// Notes where focus came from as it enters the drawer from the panel underneath: the card it was
	// opened from, or the one the panel put focus back on after a page opened over the drawer closed.
	// A dialog the drawer opened comes after it in the page and doesn't count.
	const handleQuickLookFocus = useCallback((ev) => {
		if (underDrawer(ev.currentTarget, ev.relatedTarget)) quickLookReturnRef.current = ev.relatedTarget;
	}, []);

	// A panel that comes back under the drawer, after a page opened over it closes, puts its own
	// focus back once it has loaded. That's where Back should land, and the drawer keeps the focus.
	useEffect(() => {
		if (!quickLookShown) return undefined;
		const keep = (ev) => {
			if (!underDrawer(quickLookLayerRef.current, ev.target)) return;
			quickLookReturnRef.current = ev.target;
			window.requestAnimationFrame(() => {
				if (quickLookRef.current && underDrawer(quickLookLayerRef.current, document.activeElement)) Spotlight.focus(QUICK_LOOK_ID);
			});
		};
		document.addEventListener('focusin', keep, true);
		return () => document.removeEventListener('focusin', keep, true);
	}, [quickLookShown]);

	const handleQuickLookAutoPlayed = useCallback(() => {
		setQuickLook((open) => (open ? {...open, autoPlay: false} : open));
	}, []);

	// The hub registers one key handler. It gets a key after every owner above it (gates, readers,
	// the keyboard and every dialog) and before the Guide and Exit remaps, on keydown and on keyup.
	// A keyup goes to it only when its keydown did, so a press another owner took never ends there.
	const hubKeyHandlerRef = useRef(null);
	const hubKeysDownRef = useRef(new Set());
	const registerHubKeyHandler = useCallback((fn) => {
		hubKeyHandlerRef.current = typeof fn === 'function' ? fn : null;
		hubKeysDownRef.current.clear();
	}, []);
	// Back over a kickoff notice that offers "OK to switch" on the hub's gallery dismisses it, before
	// the hub sees the key. Set further down, where the notice is known.
	const hubNoticeBackRef = useRef(null);
	const hubOwnsKeysRef = useRef(false);
	hubOwnsKeysRef.current = panelIndex === PANELS.HUB &&
		!isPinGateActive && !isPinChecking && !timesUp && !setupWizardActive &&
		!showExitDialog && !syncPlayDialogOpen && !updateInfo && !showAccountModal && !showServerMessages &&
		!showSettingsPanel && !quickLookShown && !showShuffleOverlay && !photoViewerItem && !reading && !unreadableBook;
	const offerKeyToHub = (e) => {
		const handler = hubKeyHandlerRef.current;
		if (!handler || !hubOwnsKeysRef.current || isTvKeyboardVisible()) return false;
		let consumed = false;
		try {
			consumed = handler(e) === true;
		} catch (err) {
			console.error('[TVHub] key handler failed:', err);
		}
		if (consumed) {
			e.preventDefault();
			e.stopPropagation();
		}
		return consumed;
	};

	useEffect(() => {
		const handleKeyUp = (e) => {
			if (!hubKeysDownRef.current.has(e.keyCode)) return;
			hubKeysDownRef.current.delete(e.keyCode);
			offerKeyToHub(e);
		};
		window.addEventListener('keyup', handleKeyUp, true);
		return () => window.removeEventListener('keyup', handleKeyUp, true);
	}, []); // eslint-disable-line react-hooks/exhaustive-deps

	const [launchStep, setLaunchStep] = useState('waiting');
	const leftRef = useRef(false);
	const leave = useCallback(() => {
		if (leftRef.current) return;
		leftRef.current = true;
		onExit();
	}, [onExit]);
	const signInOnly = launch?.type === 'login';
	// The root is only passed through on the way to the launched page and back, so it isn't drawn.
	const rootHidden = Boolean(onExit) && isAuthenticated && launch?.type !== 'now' && launchStep !== 'stay';
	const atRoot = panelIndex === PANELS.BROWSE || panelIndex === PANELS.HUB;
	const overlayOpen = showExitDialog || syncPlayDialogOpen || showAccountModal || showServerMessages || showSettingsPanel ||
		quickLookShown || showShuffleOverlay || Boolean(photoViewerItem) || Boolean(reading) || Boolean(unreadableBook);
	const leavesOnBack = Boolean(onExit) && !signInOnly && !setupWizardActive && launchStep !== 'open';
	const leavesAtRoot = Boolean(onExit) && launch?.type === 'now' && panelIndex === rootPanel && !overlayOpen && !updateInfo;

	const remoteAppRef = useRef(null);
	useEffect(() => {
		const handleKeyDown = (e) => {
			if ((leavesOnBack || leavesAtRoot) && !isTvKeyboardVisible() && (isBackKey(e) || isExitKey(e))) {
				e.preventDefault();
				e.stopPropagation();
				if (isBackKey(e) && itemMenuBackRef.current?.()) return;
				leave();
				return;
			}
			// An arrow press means the user is done pointing. Spotlight flips
			// this itself, but its window listener sits behind components that
			// stop propagation, and a set pointer flag makes every programmatic
			// focus move a no op. This runs in capture, so the flag is down
			// before any component handles the key.
			if ((e.keyCode === KEYS.UP || e.keyCode === KEYS.DOWN || e.keyCode === KEYS.LEFT || e.keyCode === KEYS.RIGHT) && Spotlight.getPointerMode()) {
				Spotlight.setPointerMode(false);
			}
			// The photo viewer, the book readers and their dialog take Back themselves, from a
			// listener beside this one on the window, so this one stays out of it.
			if (showShuffleOverlay || photoViewerItem || reading || unreadableBook) {
				return;
			}
			if (isTvKeyboardVisible()) {
				return;
			}
			if (e.keyCode === KEYS.BACKSPACE && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) {
				return;
			}
			if (hubOwnsKeysRef.current && isBackKey(e) && hubNoticeBackRef.current?.()) {
				e.preventDefault();
				e.stopPropagation();
				return;
			}
			if (hubOwnsKeysRef.current && hubKeyHandlerRef.current && !isTvKeyboardVisible()) {
				hubKeysDownRef.current.add(e.keyCode);
				if (offerKeyToHub(e)) return;
			}
			// The remote's Guide key opens the live TV guide from anywhere, and Exit goes home rather
			// than closing the app. The player handles both itself.
			const remapped = e.keyCode === KEYS.GUIDE || isExitKey(e);
			if (remapped && panelIndex !== PANELS.PLAYER && panelIndex !== PANELS.LOGIN && !hubShell &&
				!isPinGateActive && !isPinChecking && !timesUp && !setupWizardActive) {
				e.preventDefault();
				if (isExitKey(e)) remoteAppRef.current?.goHome();
				else if (panelIndex !== PANELS.LIVETV) navigateTo(PANELS.LIVETV);
				return;
			}
			// The panel under Quick Look's drawer doesn't take the remote. A press that finds focus there,
			// because the drawer was still loading or the panel put its own focus back, brings it into
			// the drawer instead. Anything after the drawer in the page, a dialog, is left alone.
			const layer = quickLookLayerRef.current;
			const active = document.activeElement;
			if (
				quickLookShown && layer && [KEYS.UP, KEYS.DOWN, KEYS.LEFT, KEYS.RIGHT, KEYS.ENTER].indexOf(e.keyCode) >= 0 &&
				(!active || active === document.body || underDrawer(layer, active))
			) {
				e.preventDefault();
				e.stopPropagation();
				Spotlight.focus(QUICK_LOOK_ID);
				return;
			}
			if (isBackKey(e)) {
				e.preventDefault();
				e.stopPropagation();

				if (isPinGateActive || isPinChecking || timesUp) {
					return;
				}

				if (setupWizardActive) {
					setupWizardBackRef.current?.();
					return;
				}

				if (showExitDialog) {
					return;
				}

				// The dialog closes itself on back, but its listener shares the
				// window with this one and stopPropagation does not reach a
				// sibling, so the same press otherwise falls through to the
				// panel underneath and asks to exit the app.
				if (syncPlayDialogOpen) {
					closeSyncPlay();
					return;
				}

				if (updateInfo) {
					dismissUpdate();
					return;
				}

				if (showAccountModal) {
					setShowAccountModal(false);
					return;
				}

				if (showServerMessages) {
					if (!serverMessagesBackRef.current?.()) setShowServerMessages(false);
					return;
				}

				if (showSettingsPanel) {
					return;
				}

				if (itemMenuBackRef.current?.()) return;

				if (quickLookShown) {
					if (!quickLookBackRef.current?.()) closeQuickLook();
					return;
				}

				// Back at the hub never closes the app. With the hub as the root, Back on Home goes to it.
				if (panelIndex === PANELS.HUB) {
					return;
				}
				if (panelIndex === PANELS.YOUTUBE) {
					handleBack();
					return;
				}
				if (panelIndex === PANELS.BROWSE && hubRoot) {
					if (backHandlerRef.current?.()) return;
					handleBack();
					return;
				}
				if (panelIndex === PANELS.BROWSE || panelIndex === PANELS.LOGIN) {
					// Sign-in walks its own screens, and home returns a scrolled row
					// list to the top, before back means exit
					if (backHandlerRef.current?.()) return;
					// Another client pressing back never closes the app on the viewer.
					if (e.fromRemote) return;
					if (settings.exitConfirmation === false) {
						performAppCleanup();
						exitApp();
					} else {
						setShowExitDialog(true);
					}
					return;
				}
				if (panelIndex === PANELS.PLAYER || panelIndex === PANELS.SETTINGS) {
					return;
				}
				if (backHandlerRef.current?.()) return;
				// Pop item stack for same-panel back navigation
				if (panelIndex === PANELS.DETAILS && detailsItemStackRef.current.length > 0) {
					setSelectedItem(detailsItemStackRef.current.pop());
					return;
				}
				handleBack();
			}
		};

		window.addEventListener('keydown', handleKeyDown, true);
		return () => window.removeEventListener('keydown', handleKeyDown, true);
	}, [panelIndex, navigateTo, handleBack, performAppCleanup, settings.exitConfirmation, showAccountModal, showServerMessages, showExitDialog, showSettingsPanel, showShuffleOverlay, photoViewerItem, reading, unreadableBook, isPinGateActive, isPinChecking, timesUp, setupWizardActive, updateInfo, dismissUpdate, syncPlayDialogOpen, closeSyncPlay, quickLookShown, closeQuickLook, hubRoot, hubShell, leavesOnBack, leavesAtRoot, leave]); // eslint-disable-line react-hooks/exhaustive-deps

	// The account stays saved, so it can be chosen again from the picker once its hours are back.
	const handleTimesUpSwitchUser = useCallback(() => {
		leaveSession();
		setPanelHistory([]);
		setPanelIndex(PANELS.LOGIN);
	}, [leaveSession]);

	const handleLoggedIn = useCallback(() => {
		setPanelHistory([]);
		navigateTo(rootPanel, false);
	}, [navigateTo, rootPanel]);

	// Every way out of the wizard lands on home, whether it was the first run
	// or a re run started from Settings.
	const handleSetupWizardDone = useCallback(() => {
		setSetupWizardActive(false);
		setShowSettingsPanel(false);
		setPanelHistory([]);
		navigateTo(rootPanel, false);
	}, [navigateTo, rootPanel]);

	const handleRunSetupWizard = useCallback(() => {
		beginSetupWizardRerun();
		setSetupWizardActive(true);
	}, []);

	const handleShuffle = useCallback(() => {
		const current = Spotlight.getCurrent();
		const spotlightId = current?.getAttribute?.('data-spotlight-id') || current?.id || 'navbar-shuffle';
		setShuffleOriginSpotlightId(spotlightId);
		setShowShuffleOverlay(true);
	}, []);

	// The guide hands over its lineup, in its own order, for the player's channel carousel.
	const handlePlayChannel = useCallback((channel, lineup) => {
		if (!channelAllowed()) return;
		setPlayingItem(channel);
		setPlaybackOptions(lineup?.length ? {liveTvChannels: lineup} : null);
		setIsResume(false);
		navigateTo(PANELS.PLAYER);
	}, [navigateTo, channelAllowed]);

	const openFullPage = useCallback((item) => {
		if (panelIndex === PANELS.DETAILS && selectedItem) {
			// One episode to the next takes its place, so Back leaves the run of episodes in one press.
			if (selectedItem.Type !== 'Episode' || item.Type !== 'Episode') detailsItemStackRef.current.push(selectedItem);
			setSelectedItem(item);
		} else {
			detailsItemStackRef.current = [];
			setSelectedItem(item);
			navigateTo(PANELS.DETAILS);
		}
	}, [navigateTo, panelIndex, selectedItem]);

	// Open full page swaps the drawer for the title's page, and a season's page opens over the drawer,
	// which comes back with Back.
	const handleQuickLookFullPage = useCallback((item, replace) => {
		if (replace) quickLookRef.current = quickLookRef.current?.previous || null;
		setDetailsAutoPlay(false);
		openFullPage(item);
	}, [openFullPage]);

	const handleSelectItem = useCallback((item, autoPlay = false) => {
		setDetailsAutoPlay(Boolean(autoPlay) && item?.Type !== 'Audio' && !isLiveTvChannel(item));
		// A channel has no details worth landing on, so it tunes straight away.
		if (isLiveTvChannel(item)) {
			handlePlayChannel(item);
			return;
		}
		if (item.Type === 'Photo') {
			setPhotoViewerItem(item);
			return;
		}
		if (item.Type === 'PhotoAlbum') {
			setSelectedLibrary(item);
			navigateTo(PANELS.LIBRARY);
			return;
		}
		if (item.Type === 'Audio') {
			setPlayingItem(item);
			setPlaybackOptions(null);
			setIsResume(false);
			navigateTo(PANELS.PLAYER);
			return;
		}
		// Quick Look opens a title it draws in a drawer over the panel it was picked on, or over the
		// drawer it was picked in. One picked on a title's own page or in the player gets its full page.
		if (
			settings.detailScreenStyle === 'v8' && !isKidsMode(settings) && panelIndex !== PANELS.DETAILS &&
			panelIndex !== PANELS.PLAYER && (!item.Type || drawsStage(item.Type))
		) {
			setDetailsAutoPlay(false);
			setQuickLook((open) => ({item, autoPlay: Boolean(autoPlay), panel: panelIndex, previous: open}));
			return;
		}
		openFullPage(item);
	}, [navigateTo, panelIndex, handlePlayChannel, openFullPage, settings]);

	// A song or a channel plays as soon as it's picked, so only the rest wait for their screen to start them.
	const handlePlayFromMenu = useCallback((item) => {
		handleSelectItem(item, true);
	}, [handleSelectItem]);

	const handleAutoPlayed = useCallback(() => setDetailsAutoPlay(false), []);

	// The fast pages take the tiles themselves and open them as a launch.
	useEffect(() => {
		if (fromFastPages) {
			startTileRead = true;
			return undefined;
		}
		const onDeepLink = (e) => setDeepLink(e.detail || null);
		window.addEventListener('moonfin:deepLink', onDeepLink);
		let cancelled = false;
		let readTile = null;
		if (isTizen()) {
			import('@moonfin/platform-tizen/smarthub').then(({handleDeepLink}) => {
				if (cancelled) return;
				readTile = handleDeepLink;
				window.addEventListener('appcontrol', readTile);
				if (!startTileRead) readTile();
				startTileRead = true;
			}).catch(() => {});
		}
		return () => {
			cancelled = true;
			window.removeEventListener('moonfin:deepLink', onDeepLink);
			if (readTile) window.removeEventListener('appcontrol', readTile);
		};
	}, [fromFastPages]);

	useEffect(() => {
		if (!isTizen() || !isAuthenticated) return undefined;
		let cancelled = false;
		let timer = null;
		Promise.all([import('@moonfin/platform-tizen/smarthub'), import('@moonfin/platform-tizen/deviceProfile')]).then(([{runSmartViewUpdate}, {detectTizenVersion}]) => {
			if (cancelled || detectTizenVersion() <= 3) return;
			const update = () => {
				smartHubUpdatedAt = Date.now();
				runSmartViewUpdate();
			};
			if (Date.now() - smartHubUpdatedAt >= SMART_HUB_MS) update();
			timer = setInterval(update, SMART_HUB_MS);
		}).catch(() => {});
		return () => {
			cancelled = true;
			clearInterval(timer);
		};
	}, [isAuthenticated]);

	const openTile = (tile) => {
		if (tile.serverId && user.ServerId && tile.serverId !== user.ServerId) return;
		handleSelectItem({Id: tile.id, Type: tile.type === 'episode' ? 'Episode' : 'Movie'}, settings.continueWatchingDefaultAction === 'play');
	};

	// The tiles are Continue Watching and Next Up, so they go where those cards go on Home. A tile
	// left from another server is dropped.
	useEffect(() => {
		if (!deepLink?.id || !isAuthenticated || !settingsLoaded || !user || pinPending || timesUp) return;
		setDeepLink(null);
		openTile(deepLink);
	}, [deepLink, isAuthenticated, settingsLoaded, user, pinPending, timesUp, handleSelectItem, settings.continueWatchingDefaultAction]); // eslint-disable-line react-hooks/exhaustive-deps

	const handleViewPhoto = useCallback((item, siblings) => {
		setPhotoViewerItem(item);
		setPhotoViewerItems(siblings || []);
	}, []);

	const handleClosePhotoViewer = useCallback(() => {
		setPhotoViewerItem(null);
		setPhotoViewerItems([]);
	}, []);

	const handleCloseReader = useCallback(() => {
		setReading(null);
	}, []);

	const handleCloseUnreadableBook = useCallback(() => {
		const returnTo = unreadableBook?.returnTo;
		setUnreadableBook(null);
		if (returnTo) setTimeout(() => Spotlight.focus(returnTo), 0);
	}, [unreadableBook]);

	const openBook = useCallback((item) => {
		const reader = bookReader(item);
		if (reader && (!reader.newer || supportsNewerBookFormats())) {
			setReading({item, reader});
		} else {
			setUnreadableBook({ext: reader ? reader.ext : null, returnTo: Spotlight.getCurrent()});
		}
	}, []);

	const handleSelectLibrary = useCallback(async (library) => {
		if (isLiveTvLibrary(library)) {
			if (settings.liveTvSkipGuide) {
				let channels = null;
				try {
					channels = await api.getLiveTvChannels(0, 1);
				} catch {
					channels = null;
				}
				const firstChannel = channels?.Items?.[0];
				if (firstChannel && channelAllowed()) {
					setPlayingItem(firstChannel);
					setPlaybackOptions(null);
					setIsResume(false);
					navigateTo(PANELS.PLAYER);
					return;
				}
			}
			navigateTo(PANELS.LIVETV);
			return;
		}
		if (isGameLibrary(library.Id, library.CollectionType, library.Name)) {
			// Every /Moonfin/Games call matches on the plugin's id, which is not always the
			// user-view id this library arrived with.
			setSelectedGameLibrary({...library, Id: resolveGameLibraryId(library)});
			navigateTo(PANELS.GAMES);
			return;
		}
		setSelectedLibrary(library);
		setGenreFilter(null);
		setStudioFilter(null);
		navigateTo(PANELS.LIBRARY);
	}, [api, navigateTo, settings.liveTvSkipGuide, channelAllowed]);

	const handleSelectStudio = useCallback((studioName) => {
		if (!studioName) return;
		setStudioFilter(studioName);
		setGenreFilter(null);
		setSelectedLibrary(null);
		navigateTo(PANELS.LIBRARY);
	}, [navigateTo]);

	const handleSelectGameSystem = useCallback((gameLibrary, system) => {
		setSelectedGameLibrary(gameLibrary);
		setSelectedGameSystem(system);
		navigateTo(PANELS.GAME_SYSTEM);
	}, [navigateTo]);

	const handleSelectGame = useCallback((gameLibrary, game) => {
		setSelectedGameLibrary(gameLibrary);
		setSelectedGame(game);
		navigateTo(PANELS.GAME_DETAILS);
	}, [navigateTo]);

	const handlePlayGame = useCallback(async (gameLibrary, game, opts) => {
		if (backgroundMusic) await remoteControl.runPlayerCommand('stop');
		setSelectedGameLibrary(gameLibrary);
		setSelectedGame(game);
		setGameStartFresh(!!(opts && opts.fresh));
		navigateTo(PANELS.GAME_PLAYER);
	}, [navigateTo, backgroundMusic]);

	const handlePlay = useCallback(async (item, resume, options) => {
		if (isBookItem(item)) {
			openBook(item);
			return;
		}
		if (isLiveTvChannel(item) && !channelAllowed()) return;
		// Music left playing behind the screens reports its stop before the new item opens.
		if (backgroundMusic) await remoteControl.releasePlayer();
		// Plex has no SyncPlay, so a Plex item neither joins a group nor opens it.
		const itemOnPlex = (item._serverType || serverType) === 'plex';
		if (isSyncPlayInGroup && !itemOnPlex) {
			syncPlaySetNewQueue([item.Id]);
		} else if (!itemOnPlex && settings.syncplayEnabled !== false && settings.syncplayAutoOpen) {
			openSyncPlay();
		}
		setPlayingItem(item);
		setPlaybackOptions(options || null);
		setIsResume(!!resume);
		navigateTo(PANELS.PLAYER);
	}, [navigateTo, isSyncPlayInGroup, openSyncPlay, serverType, settings.syncplayAutoOpen, settings.syncplayEnabled, syncPlaySetNewQueue, backgroundMusic, openBook, channelAllowed]);

	const playSyncPlayItem = useCallback((item) => {
		if (panelIndex === PANELS.PLAYER && playingItem?.Id === item.Id) return;
		// Opened where the group is: a set started at the beginning is only
		// seeked there by the server afterwards, which on a transcode means
		// starting the stream twice while everyone waits.
		const startPositionTicks = getSyncPlayPositionTicks();
		setPlayingItem(item);
		setPlaybackOptions(startPositionTicks > 0 ? {startPositionTicks} : null);
		setIsResume(false);
		navigateTo(PANELS.PLAYER);
	}, [panelIndex, playingItem, navigateTo, getSyncPlayPositionTicks]);

	// The group queued something, so the player has to take over. Reorders and
	// repeat/shuffle toggles arrive the same way and only count when they
	// change what is playing.
	useEffect(() => {
		const update = syncPlayQueueUpdate;
		if (!update || update === handledSyncPlayQueueRef.current) return;
		handledSyncPlayQueueRef.current = update;
		if (!update.startsPlayback && playingItem?.Id === update.item.Id) return;
		playSyncPlayItem(update.item);
	}, [syncPlayQueueUpdate, playingItem, playSyncPlayItem]);

	// The SyncPlay dialog sits above every panel and holds the remote focus, so
	// it can't stay up over a player the group is driving: a member waiting in
	// it when the group starts, or a group created from over the player through
	// the auto-open flow, would otherwise only see the state badge change.
	useEffect(() => {
		if (syncPlayDialogOpen && isSyncPlayInGroup && panelIndex === PANELS.PLAYER) closeSyncPlay();
	}, [syncPlayDialogOpen, isSyncPlayInGroup, panelIndex, closeSyncPlay]);

	// Moving on to another item from inside the player. The next episode starts at the top, and
	// one the viewer picked by hand from the episode browser passes `resume` so an episode they
	// were part way through carries on from where it stopped.
	const handlePlayNext = useCallback((item, options) => {
		setPlayingItem(item);
		setPlaybackOptions(prev => {
			if (prev?.audioPlaylist?.some(t => t.Id === item.Id)) {
				return {audioPlaylist: prev.audioPlaylist};
			}
			if (prev?.videoQueue?.some(e => e.Id === item.Id)) {
				return {videoQueue: prev.videoQueue};
			}
			if (prev?.liveTvChannels?.some(c => c.Id === item.Id)) {
				return {liveTvChannels: prev.liveTvChannels};
			}
			return null;
		});
		setIsResume(options?.resume === true);
	}, []);

	const handlePlayerEnd = useCallback(() => {
		// Episodes played on from inside the player (next episode, the episode browser) leave the
		// episode page underneath on the one it was opened for, so back lands on the episode that
		// was actually last playing. Only an episode page follows: a series or movie page stays put.
		if (
			panelHistory[panelHistory.length - 1] === PANELS.DETAILS &&
			selectedItem?.Type === 'Episode' &&
			playingItem?.Type === 'Episode' &&
			playingItem.Id !== selectedItem.Id
		) {
			setSelectedItem(playingItem);
		}
		setIsPlayerPaused(false);
		setPlayingItem(null);
		setPlaybackOptions(null);
		setIsResume(false);
		setMusicInBackground(false);
		// Music stopped from the mini player ends wherever the viewer already is.
		if (panelIndex === PANELS.PLAYER) handleBack();
		window.dispatchEvent(new CustomEvent('moonfin:browseRefresh'));
	}, [handleBack, panelHistory, selectedItem, playingItem, panelIndex]);

	const handlePlayerBackground = useCallback(() => {
		setMusicInBackground(true);
		handleBack();
	}, [handleBack]);

	const handleOpenMusic = useCallback(() => navigateTo(PANELS.PLAYER), [navigateTo]);

	// Landing on the player screen by any route takes the music out of the background.
	useEffect(() => {
		if (panelIndex === PANELS.PLAYER) setMusicInBackground(false);
	}, [panelIndex]);

	// The guide button on the live TV OSD always lands on the guide, not wherever
	// playback was launched from. When the player was opened from the guide its
	// history entry is dropped so back doesn't bounce through the guide twice.
	const handlePlayerGuide = useCallback(() => {
		setIsPlayerPaused(false);
		setPlayingItem(null);
		setPlaybackOptions(null);
		setIsResume(false);
		setPanelHistory(prev => (prev[prev.length - 1] === PANELS.LIVETV ? prev.slice(0, -1) : prev));
		showPanel(PANELS.LIVETV);
	}, [showPanel]);

	const handleOpenSearch = useCallback(() => {
		navigateTo(PANELS.SEARCH);
	}, [navigateTo]);

	const handleOpenSettings = useCallback(() => {
		setSettingsInitialView(null);
		setShowSettingsPanel(true);
	}, []);

	const handleOpenFriends = useCallback(() => {
		setSettingsInitialView('friends');
		setShowSettingsPanel(true);
	}, []);

	const handleCloseSettingsPanel = useCallback(() => {
		setShowSettingsPanel(false);
	}, []);

	// Settings sits over everything, so picking something in it has to step out of the way first.
	const handleSelectItemFromSettings = useCallback((item) => {
		setShowSettingsPanel(false);
		handleSelectItem(item);
	}, [handleSelectItem]);

	const handleOpenAccountModal = useCallback(() => {
		setShowAccountModal(true);
	}, []);

	const handleCloseAccountModal = useCallback(() => {
		setShowAccountModal(false);
	}, []);

	const handleOpenServerMessages = useCallback(() => {
		setShowServerMessages(true);
	}, []);

	const handleCloseServerMessages = useCallback(() => {
		setShowServerMessages(false);
	}, []);

	// Opens the messages window for messages the admin marked as open the window.
	// Nothing else opens on its own, and playback is left alone until it ends.
	useEffect(() => {
		if (!isAuthenticated || panelIndex === PANELS.PLAYER || panelIndex === PANELS.YOUTUBE || pendingPopups.length === 0) return;
		markPopupsRead();
		setShowServerMessages(true);
	}, [isAuthenticated, panelIndex, pendingPopups, markPopupsRead]);

	const handleCancelExitDialog = useCallback(() => {
		setShowExitDialog(false);
	}, []);

	const handleCloseShuffleOverlay = useCallback(() => {
		setShowShuffleOverlay(false);
	}, []);

	const handleRetryConnection = useCallback(() => {
		revalidateSession(true);
	}, [revalidateSession]);

	const handleOpenFavorites = useCallback(() => {
		navigateTo(PANELS.FAVORITES);
	}, [navigateTo]);

	const handleOpenGenres = useCallback(() => {
		navigateTo(PANELS.GENRES);
	}, [navigateTo]);

	const handleOpenLiveTv = useCallback(() => {
		navigateTo(PANELS.LIVETV);
	}, [navigateTo]);

	const handleSelectGenre = useCallback((genre, library) => {
		// A genre merged across servers has no single library to open, so it goes to the browse
		// screen that queries every server instead of the library screen.
		if (genre._unifiedGenre) {
			setSelectedGenre(genre);
			navigateTo(PANELS.GENRE_BROWSE);
			return;
		}
		setGenreFilter(genre.name);
		setStudioFilter(null);
		if (library) {
			setSelectedLibrary(library);
		} else if (genre._serverUrl) {
			setSelectedLibrary({
				Id: null,
				Name: genre.name,
				_serverUrl: genre._serverUrl,
				_serverType: genre._serverType,
				_serverAccessToken: genre._serverAccessToken,
				_serverUserId: genre._serverUserId,
				_serverName: genre._serverName,
				_serverId: genre._serverId
			});
		} else {
			setSelectedLibrary(null);
		}
		navigateTo(PANELS.LIBRARY);
	}, [navigateTo]);

	const handleSelectGenreFromBrowse = useCallback((genre) => {
		if (!genre?.name) return;
		setSelectedGenre(genre);
		navigateTo(PANELS.GENRE_BROWSE);
	}, [navigateTo]);

	// A cast entry comes without a type, so it's marked as a person to open in whichever detail style is chosen.
	const handleSelectPerson = useCallback((person) => {
		if (!person?.Id) return;
		const item = person.Type ? person : {...person, Type: 'Person'};
		handleSelectItem(item);
	}, [handleSelectItem]);

	const handleSelectPersonFromPlayer = useCallback((person) => {
		if (!person?.Id) return;
		setIsPlayerPaused(false);
		setPlayingItem(null);
		setPlaybackOptions(null);
		setIsResume(false);
		const item = person.Type ? person : {...person, Type: 'Person'};
		setSelectedItem(item);
		navigateTo(PANELS.DETAILS, false);
	}, [navigateTo]);

	const handleOpenRecordings = useCallback(() => {
		navigateTo(PANELS.RECORDINGS);
	}, [navigateTo]);

	const handlePlayRecording = useCallback((recording) => {
		setPlayingItem(recording);
		setPlaybackOptions(null);
		setIsResume(false);
		navigateTo(PANELS.PLAYER);
	}, [navigateTo]);

	const handleOpenSeerr = useCallback(() => {
		navigateTo(PANELS.SEERR_DISCOVER);
	}, [navigateTo]);

	// Home in the navigation always means Home. Exit, the player's Exit and a server's GoHome go to
	// the root, which is Home too unless the hub is on.
	const resetNavigation = useCallback(() => {
		setPanelHistory([]);
		setSelectedItem(null);
		setSelectedLibrary(null);
		setSelectedGenre(null);
		setGenreFilter(null);
		setStudioFilter(null);
		setSeerrBrowse(null);
		setSeerrPerson(null);
	}, []);

	const handleHome = useCallback(() => {
		resetNavigation();
		window.dispatchEvent(new CustomEvent('moonfin:browseRefresh'));
		setPanelIndex(PANELS.BROWSE);
	}, [resetNavigation]);

	const goRoot = useCallback(() => {
		if (rootPanelRef.current !== PANELS.HUB) {
			handleHome();
			return;
		}
		resetNavigation();
		setHubResetToken((token) => token + 1);
		setPanelIndex(PANELS.HUB);
	}, [handleHome, resetNavigation]);

	// Exit in the player goes home, past wherever playback was started from.
	const handlePlayerHome = useCallback(() => {
		setIsPlayerPaused(false);
		setPlayingItem(null);
		setPlaybackOptions(null);
		setIsResume(false);
		goRoot();
	}, [goRoot]);

	const handlePlayerHomeRef = useRef(null);
	handlePlayerHomeRef.current = handlePlayerHome;

	// Home pressed in the navigation while Home is showing draws a new media bar set.
	const handleNavHome = useCallback(() => {
		if (panelIndex === PANELS.BROWSE) {
			window.dispatchEvent(new CustomEvent('moonfin:browseRefresh', {detail: {newMediaBar: true}}));
			return;
		}
		handleHome();
	}, [panelIndex, handleHome]);

	const showRemoteMessage = useCallback((text, header) => {
		setRemoteMessage({key: Date.now(), title: header?.trim() || $L('Remote message'), body: text});
	}, []);

	// Another client sending something to play here. It starts where that client asked rather than
	// at this one's resume point, and a run of items plays as a queue of the kind the first one is.
	// Over a player already running, the new item takes its place the way the next one would.
	const playFromRemote = useCallback(async (itemIds, options) => {
		const links = youTubeLinkRef.current;
		const loaded = await Promise.all(itemIds.map((id) => api.getItem(id).catch(() => null)));
		const items = loaded.filter(Boolean);
		if (!items.length || links !== youTubeLinkRef.current) return;
		const item = items[Math.min(Math.max(options.startIndex, 0), items.length - 1)];
		if (isLiveTvChannel(item) && !channelAllowed()) return;
		const queue = items.filter((entry) => isAudioItem(entry) === isAudioItem(item));
		const playOptions = {
			startPositionTicks: options.startPositionTicks || 0,
			audioStreamIndex: options.audioStreamIndex,
			subtitleStreamIndex: options.subtitleStreamIndex,
			mediaSourceId: options.mediaSourceId,
			...(queue.length > 1 ? {[isAudioItem(item) ? 'audioPlaylist' : 'videoQueue']: queue} : {})
		};
		if (panelIndex !== PANELS.PLAYER) {
			handlePlay(item, false, playOptions);
			return;
		}
		await remoteControl.releasePlayer();
		if (links !== youTubeLinkRef.current) return;
		setPlayingItem(item);
		setPlaybackOptions(playOptions);
		setIsResume(false);
	}, [api, panelIndex, handlePlay, channelAllowed]);

	// Queued from another client onto what's playing, music onto the playlist and video onto the
	// queue, so what comes next follows the same order it would if it had been queued here.
	const queueFromRemote = useCallback(async (itemIds, playNext) => {
		if (!playingItem) return;
		const loaded = await Promise.all(itemIds.map((id) => api.getItem(id).catch(() => null)));
		const items = loaded.filter((entry) => entry && isAudioItem(entry) === isAudioItem(playingItem));
		if (!items.length) return;
		const key = isAudioItem(playingItem) ? 'audioPlaylist' : 'videoQueue';
		setPlaybackOptions((prev) => {
			const queue = prev?.[key]?.length ? prev[key] : [playingItem];
			const at = queue.findIndex((entry) => entry.Id === playingItem.Id);
			const next = playNext && at >= 0
				? [...queue.slice(0, at + 1), ...items, ...queue.slice(at + 1)]
				: [...queue, ...items];
			return {...prev, [key]: next};
		});
	}, [api, playingItem]);

	const [remoteSearch, setRemoteSearch] = useState(null);
	const clearForRemote = () => {
		dismissScreensaver();
		closeTvKeyboard();
		document.activeElement?.blur?.();
		setShowSettingsPanel(false);
	};
	// A shared YouTube link. `key` tells a newer link from one still waiting on the player.
	const [youTube, setYouTube] = useState(null);
	// The long press menu, or the dialog one of its entries opened.
	const closeItemMenu = () => {
		for (let i = 0; i < 3 && itemMenuBackRef.current?.(); i++);
	};
	const openYouTube = async (link) => {
		const key = ++youTubeLinkRef.current;
		const from = {panel: panelIndex, item: playingItem};
		clearForRemote();
		closeItemMenu();
		setPhotoViewerItem(null);
		setReading(null);
		setUnreadableBook(null);
		setShowShuffleOverlay(false);
		setShowExitDialog(false);
		setShowAccountModal(false);
		setShowServerMessages(false);
		if (syncPlayDialogOpen) closeSyncPlay();
		if (updateInfo) dismissUpdate();
		try {
			await remoteControl.releasePlayer();
		} catch (error) {
			console.warn('[App] Releasing the player failed:', error);
		}
		if (key !== youTubeLinkRef.current) return;
		// Again, for a dialog that had a level of its own to step out of first.
		closeItemMenu();
		remoteAppRef.current.showYouTube({...link, key}, from);
	};
	remoteAppRef.current = {
		playYouTube: (link) => {
			if (!channelAllowed() || document.hidden ||
				[PANELS.LOGIN, PANELS.ADD_SERVER, PANELS.ADD_USER].includes(panelIndex)) return false;
			openYouTube(link);
			return true;
		},
		showYouTube: (video, from) => {
			// The link gives way once the viewer or another client has gone elsewhere, or a gate has
			// opened. A player it already released must not stay behind.
			if (panelIndex !== from.panel || playingItem !== from.item || !channelAllowed()) {
				if (from.item && playingItem === from.item) handlePlayerEnd();
				return;
			}
			setPlayingItem(null);
			setPlaybackOptions(null);
			setIsResume(false);
			setIsPlayerPaused(false);
			setMusicInBackground(false);
			setYouTube(video);
			navigateTo(PANELS.YOUTUBE, panelIndex !== PANELS.PLAYER);
		},
		notifyInteraction: dismissScreensaver,
		wakeScreensaver,
		goToSearch: (search) => {
			clearForRemote();
			setRemoteSearch(search);
			// The player has already returned to its previous panel. Do not
			// put the now-closed player into Search's back history.
			navigateTo(PANELS.SEARCH, panelIndex !== PANELS.PLAYER && panelIndex !== PANELS.SEARCH);
		},
		goHome: () => {
			clearForRemote();
			goRoot();
		},
		showMessage: showRemoteMessage,
		playItems: playFromRemote,
		queueItems: queueFromRemote
	};

	useEffect(() => remoteControl.setAppControls(remoteAppRef), []);

	const openLaunch = () => {
		switch (launch.type) {
			case 'channel':
				return handlePlayChannel(launch.channel, launch.lineup);
			case 'play':
				return handlePlay(launch.item, launch.resume, launch.options);
			case 'library': {
				const library = findLibrary(libraries, launch.name);
				return library && handleSelectLibrary(library);
			}
			case 'search':
				return handleOpenSearch();
			case 'settings':
				return handleOpenSettings();
			case 'tile':
				return openTile(launch.tile);
			case 'remote':
				return remoteAppRef.current[launch.name]?.(...launch.args);
			default:
				return undefined;
		}
	};
	const launchReady = Boolean(launch) && launchStep === 'waiting' && atRoot && isAuthenticated && settingsLoaded && authChecked &&
		Boolean(user?.Id) && !pinPending && !timesUp && setupWizardChecked && !setupWizardActive &&
		(launch.type !== 'library' || libraries.length > 0);
	useEffect(() => {
		if (!launchReady) return;
		if (signInOnly) {
			// The fast pages don't take a profile with a PIN. Leaving would only ask for the PIN again.
			setLaunchStep(isSignInPinEnabled(signInPin) ? 'stay' : 'open');
			return;
		}
		setLaunchStep('sent');
		// A link that was accepted opens its page a moment later. Anything else has opened by now, or never will.
		Promise.resolve(openLaunch()).catch(() => {}).then((result) => {
			if (result !== true) setLaunchStep('open');
		});
	}, [launchReady]); // eslint-disable-line react-hooks/exhaustive-deps
	useEffect(() => {
		if (launchStep === 'sent' && !atRoot) setLaunchStep('open');
	}, [launchStep, atRoot]);
	const launchLeft = rootHidden && launchStep === 'open' && atRoot && !overlayOpen;
	useEffect(() => {
		if (launchLeft) leave();
	}, [launchLeft, leave]);

	const [seerrRequestsTab, setSeerrRequestsTab] = useState('requests');

	const handleOpenSeerrRequests = useCallback(() => {
		setSeerrRequestsTab('requests');
		navigateTo(PANELS.SEERR_REQUESTS);
	}, [navigateTo]);

	// One dispatcher for the Seerr shortcuts row, shared by home and discover.
	const handleOpenSeerrShortcut = useCallback((shortcut) => {
		switch (shortcut) {
			case 'discover':
				navigateTo(PANELS.SEERR_DISCOVER);
				break;
			case 'movies':
				setSeerrBrowse({browseType: 'all', item: {name: $L('Movies')}, mediaType: 'movie'});
				navigateTo(PANELS.SEERR_BROWSE);
				break;
			case 'series':
				setSeerrBrowse({browseType: 'all', item: {name: $L('Series')}, mediaType: 'tv'});
				navigateTo(PANELS.SEERR_BROWSE);
				break;
			case 'requests':
				setSeerrRequestsTab('requests');
				navigateTo(PANELS.SEERR_REQUESTS);
				break;
			case 'issues':
				setSeerrRequestsTab('issues');
				navigateTo(PANELS.SEERR_REQUESTS);
				break;
		}
	}, [navigateTo]);

	const handleSwitchUser = useCallback(async () => {
		await logout();
		setPanelHistory([]);
		setPanelIndex(PANELS.LOGIN);
	}, [logout]);

	const handleAddServer = useCallback(() => {
		setPanelHistory([]);
		setPanelIndex(PANELS.ADD_SERVER);
	}, []);

	const handleAddUser = useCallback(() => {
		setPanelHistory([]);
		setPanelIndex(PANELS.ADD_USER);
	}, []);

	const handleServerAdded = useCallback((result) => {
		if (!result) {
			setPanelHistory([]);
			setPanelIndex(PANELS.SETTINGS);
			return;
		}
		setPanelHistory([]);
		setPanelIndex(rootPanelRef.current);
	}, []);

	// A Seerr title opens on the same detail screen as everything else. One the library
	// already holds opens as itself, since a stand-in has nothing to play, and only a
	// title the library has never heard of keeps its Seerr identity.
	const handleSelectSeerrItem = useCallback((item) => {
		const normalized = normalizeSeerrSelection(item);
		if (!normalized) {
			return;
		}
		if (normalized.libraryId) {
			handleSelectItem({
				Id: normalized.libraryId,
				Type: normalized.mediaType === 'tv' ? 'Series' : 'Movie'
			});
			return;
		}
		handleSelectItem(seerrDetailStub(normalized));
	}, [handleSelectItem]);

	const handleSelectSeerrGenre = useCallback((genreId, genreName, mediaType) => {
		setSeerrBrowse({browseType: 'genre', item: {id: genreId, name: genreName}, mediaType});
		navigateTo(PANELS.SEERR_BROWSE);
	}, [navigateTo]);

	const handleSelectSeerrStudio = useCallback((studioId, studioName) => {
		setSeerrBrowse({browseType: 'studio', item: {id: studioId, name: studioName}, mediaType: 'movie'});
		navigateTo(PANELS.SEERR_BROWSE);
	}, [navigateTo]);

	const handleSelectSeerrNetwork = useCallback((networkId, networkName) => {
		setSeerrBrowse({browseType: 'network', item: {id: networkId, name: networkName}, mediaType: 'tv'});
		navigateTo(PANELS.SEERR_BROWSE);
	}, [navigateTo]);

	const handleSelectSeerrKeyword = useCallback((keyword, mediaType) => {
		setSeerrBrowse({browseType: 'keyword', item: keyword, mediaType});
		navigateTo(PANELS.SEERR_BROWSE);
	}, [navigateTo]);

	const handleOpenSeerrCollection = useCallback((collectionId) => {
		setSeerrCollection({collectionId});
		navigateTo(PANELS.SEERR_COLLECTION);
	}, [navigateTo]);

	const handleSelectSeerrPerson = useCallback((personId, personName) => {
		setSeerrPerson({id: personId, name: personName});
		navigateTo(PANELS.SEERR_PERSON);
	}, [navigateTo]);

	// Everywhere the detail screen can send a viewer into the Seerr side of the app, bundled
	// into one prop rather than six.
	const seerrNav = useMemo(() => ({
		onSelectItem: handleSelectSeerrItem,
		onSelectPerson: handleSelectSeerrPerson,
		onSelectKeyword: handleSelectSeerrKeyword,
		onSelectGenre: handleSelectSeerrGenre,
		onSelectNetwork: handleSelectSeerrNetwork,
		onOpenCollection: handleOpenSeerrCollection
	}), [handleSelectSeerrItem, handleSelectSeerrPerson, handleSelectSeerrKeyword, handleSelectSeerrGenre, handleSelectSeerrNetwork, handleOpenSeerrCollection]);

	// ---- TV hub ----
	// Everything below does nothing while the hub is off: no listener, no timer, no stored mark.
	const kidsMode = isKidsMode(settings);
	const [pageVisible, setPageVisible] = useState(() => typeof document === 'undefined' || !document.hidden);
	// Still set for a moment after the page comes back, so a relaunch that arrives with the return
	// counts as one after hidden.
	const pageHiddenRef = useRef(false);
	useEffect(() => {
		if (!hubRoot) return undefined;
		let timer = null;
		const onChange = () => {
			const hidden = document.hidden;
			clearTimeout(timer);
			setPageVisible(!hidden);
			if (hidden) {
				pageHiddenRef.current = true;
				youTubeRef.current.hidden = true;
			}
			else timer = setTimeout(() => { pageHiddenRef.current = false; }, MERGE_WINDOW_MS);
		};
		document.addEventListener('visibilitychange', onChange);
		return () => {
			clearTimeout(timer);
			document.removeEventListener('visibilitychange', onChange);
		};
	}, [hubRoot]);

	const hubShellShown = hubRoot && hubShell && !isAuthenticated;
	const hubGateActive = pinPending || timesUp || setupWizardActive;

	// Tizen sends a relaunch as an appcontrol with no Smart Hub payload. Playback on screen is never
	// interrupted, a page that never left goes to the root without a new PIN, and a return from
	// another app runs the full relaunch steps, which ask for the PIN again.
	useEffect(() => {
		if (!hubRoot || !isTizen()) return undefined;
		const accept = createRelaunchFilter(COLD_START_AT);
		let remove = null;
		let cancelled = false;
		import('@moonfin/platform-tizen/hubSystem').then((system) => {
			if (cancelled) return;
			remove = system.onRelaunch(() => {
				if (!accept(Date.now())) return;
				const action = relaunchAction({
					hidden: document.hidden || pageHiddenRef.current,
					playing: panelIndexRef.current === PANELS.PLAYER || panelIndexRef.current === PANELS.YOUTUBE
				});
				pageHiddenRef.current = false;
				if (action === 'full') relaunchStepsRef.current?.();
				else if (action === 'root') remoteAppRef.current?.goHome();
				if (action !== 'none') retryHubShell();
			});
		}).catch(() => {});
		return () => {
			cancelled = true;
			remove?.();
		};
	}, [hubRoot, retryHubShell]);

	// The shell asks the server again every minute while it shows, and at every return to the app.
	useEffect(() => {
		if (!hubShellShown || !pageVisible) return undefined;
		const timer = setInterval(retryHubShell, 60000);
		return () => clearInterval(timer);
	}, [hubShellShown, pageVisible, retryHubShell]);
	const wasVisibleRef = useRef(pageVisible);
	useEffect(() => {
		if (pageVisible && !wasVisibleRef.current) {
			if (hubShellShown) retryHubShell();
			if (panelIndexRef.current === PANELS.HUB) setHubResetToken((token) => token + 1);
		}
		wasVisibleRef.current = pageVisible;
	}, [pageVisible, hubShellShown, retryHubShell]);

	// Whether the profile is free of every restriction, kept at each completed check, so the shell
	// can tell whether YouTube may start without asking the server.
	const pinCheckDone = Boolean(pinSession) && pinChecked === pinSession;
	useEffect(() => {
		if (!hubRoot || !isAuthenticated || !user?.Id || !pinCheckDone || timesUp) return undefined;
		let cancelled = false;
		loadParentalControls().then(() => {
			if (cancelled) return;
			saveUnrestrictedMark(user.Id, profileUnrestricted({
				kidsMode, pinEnabled: isSignInPinEnabled(signInPin), user, blockedRatings: getBlockedRatings()
			}));
		});
		return () => { cancelled = true; };
	}, [hubRoot, isAuthenticated, user, pinCheckDone, timesUp, kidsMode, signInPin]);

	const shellMark = useMemo(
		() => hubShellShown && readUnrestrictedMark(jellyfinApi.getUserId()),
		[hubShellShown]
	);
	const hubYouTube = youTubeAllowed({kidsMode, shell: hubShellShown, unrestrictedMark: shellMark});
	const hubActive = panelIndex === PANELS.HUB && pageVisible;

	const {rows: hubRows, notice: hubNotice, dismissNotice: dismissHubNotice} = useTVHubData({
		enabled: hubRoot && (hubShellShown || (isAuthenticated && !hubGateActive)),
		menuActive: hubActive,
		settings,
		userId: hubShellShown ? null : (user?.Id || null),
		serverId: hubShellShown ? null : (user?.ServerId || null),
		allowLive: !kidsMode && !hubShellShown,
		allowYouTube: hubYouTube,
		shell: hubShellShown
	});

	// The hub may change its own settings, and only those. Turning it off stays in Settings.
	const updateHubSetting = useCallback((key, value) => {
		if (typeof key !== 'string' || key.indexOf('hub') !== 0 || key === 'hubEnabled') return;
		updateSettings({[key]: value});
	}, [updateSettings]);

	const [hubLeaving, setHubLeaving] = useState(false);
	const [hubError, setHubError] = useState(null);

	// A kickoff notice tunes through the same guard as every other channel start. Whatever played
	// stops first, with its progress report: the player hands over its own teardown as `release`,
	// else the shared release runs. A switch of panel or account, or a gate, while that runs
	// cancels the tune. Back afterwards goes to the root.
	const kickoffBusyRef = useRef(false);
	const userIdRef = useRef(user?.Id);
	userIdRef.current = user?.Id;
	const playKickoff = useCallback(async (source) => {
		if (kickoffBusyRef.current) return;
		const item = source?.item || hubNotice?.item;
		const lineup = source?.lineup || hubNotice?.lineup;
		dismissHubNotice?.();
		if (!item || !channelAllowed()) return;
		// The player already on that channel, by tune or by surfing, keeps playing: a teardown here
		// would never reload, as the item stays the same.
		if (source?.playingId != null && String(source.playingId) === String(item.Id)) return;
		const startPanel = panelIndexRef.current;
		const startUser = userIdRef.current;
		kickoffBusyRef.current = true;
		try {
			if (source?.release) await source.release();
			else if (playingItem) await remoteControl.releasePlayer();
		} catch (err) {
			console.warn('[TVHub] stopping playback for a kickoff failed:', err);
		} finally {
			kickoffBusyRef.current = false;
		}
		if (panelIndexRef.current !== startPanel || userIdRef.current !== startUser) return;
		if (!channelAllowed()) {
			// The player already let go of its stream, so it does not stay on a black screen.
			if (source?.release) handlePlayerHomeRef.current?.();
			return;
		}
		setPanelHistory([]);
		setQuickLook(null);
		setMusicInBackground(false);
		setPlayingItem(item);
		setPlaybackOptions(lineup?.length ? {liveTvChannels: lineup} : null);
		setIsResume(false);
		setPanelIndex(PANELS.PLAYER);
	}, [hubNotice, dismissHubNotice, channelAllowed, playingItem]);

	const handleHubAction = useCallback(async (action) => {
		const type = action?.type;
		setHubError(null);
		if (hubShellShown && type !== 'retry' && type !== 'youtube' && type !== 'cancel' && type !== 'signIn') return;
		switch (type) {
			case 'browse':
				navigateTo(PANELS.BROWSE);
				break;
			case 'guide':
				if (!kidsMode) navigateTo(PANELS.LIVETV);
				break;
			case 'youtube': {
				if (!hubYouTube) return;
				// Back, a newer attempt, a gate, another account or leaving the hub cancels it. A launch
				// already handed to the OS cannot be taken back, so YouTube may still come up.
				const yt = youTubeRef.current;
				const attempt = ++yt.seq;
				yt.live = attempt;
				yt.hidden = false;
				const isCancelled = () => yt.live !== attempt;
				setHubLeaving(true);
				let started = false;
				if (isTizen()) {
					try {
						const system = await import('@moonfin/platform-tizen/hubSystem');
						started = await system.launchYouTube(isCancelled);
					} catch (err) {
						started = false;
					}
				}
				// A newer attempt owns the leaving state and its own error.
				if (yt.seq !== attempt) return;
				setHubLeaving(false);
				if (isCancelled()) return;
				yt.live = 0;
				// A page that hid meanwhile most likely made way for YouTube: no error over it.
				if (!started && !yt.hidden) setHubError($L('YouTube did not start'));
				break;
			}
			case 'retry':
				if (hubShellShown) retryHubShell();
				break;
			case 'signIn':
				if (hubShellShown) leaveHubShell();
				break;
			case 'cancel':
				youTubeRef.current.live = 0;
				setHubLeaving(false);
				break;
			case 'channel':
				if (action.item) handlePlayChannel(action.item, action.lineup);
				break;
			case 'resume':
				if (action.item && !(await isBlocked(action.item))) handlePlay(action.item, true);
				break;
			case 'kickoff':
				playKickoff(action);
				break;
			default:
				break;
		}
	}, [hubShellShown, kidsMode, hubYouTube, navigateTo, retryHubShell, leaveHubShell, handlePlayChannel, handlePlay, playKickoff]);

	// A YouTube launch still on its way is cancelled once the hub is no longer on screen, a gate
	// opens, YouTube is no longer allowed, the account changes, or the app unmounts.
	const hubOnScreen = panelIndex === PANELS.HUB;
	useEffect(() => {
		const yt = youTubeRef.current;
		return () => { yt.live = 0; };
	}, [hubOnScreen, hubGateActive, hubYouTube, isAuthenticated, user?.Id]);

	// Where a kickoff notice may show, and where it offers OK (phase B 13.1). One notice for the
	// whole app, drawn here over the hub and every panel. OK switches only on the hub's gallery and
	// in the player with its controls hidden, and only with no gate or dialog of the app's open.
	const [hubMode, setHubMode] = useState(null);
	const [playerKickoffSwitch, setPlayerKickoffSwitch] = useState(false);
	const noticeShown = Boolean(hubNotice && hubRoot && !kidsMode && !hubShellShown && settings.hubNotices !== false &&
		!hubGateActive && !isPinGateActive && !isPinChecking && pageVisible);
	const appFree = !showExitDialog && !syncPlayDialogOpen && !updateInfo && !showAccountModal && !showServerMessages &&
		!showSettingsPanel && !quickLookShown && !showShuffleOverlay && !photoViewerItem && !reading && !unreadableBook &&
		!showScreensaver;
	const kickoffArmed = noticeShown && appFree && panelIndex === PANELS.PLAYER && !backgroundMusic;
	const noticeCanSwitch = noticeShown && appFree && (
		(panelIndex === PANELS.HUB && hubMode === 'gallery' && !hubLeaving) ||
		(kickoffArmed && playerKickoffSwitch)
	);
	hubNoticeBackRef.current = noticeCanSwitch && panelIndex === PANELS.HUB && !isTvKeyboardVisible()
		? () => {
			dismissHubNotice?.();
			return true;
		}
		: null;
	const handlePlayerKickoff = useCallback((source) => playKickoff({release: source?.release, playingId: source?.playingId}), [playKickoff]);

	const handleHubFailed = useCallback(() => {
		hubKeyHandlerRef.current = null;
		setHubFailed(true);
	}, []);

	// The hub never stays the panel once it is not the root, or once the shell has ended in sign-in.
	useEffect(() => {
		if (panelIndex !== PANELS.HUB) return;
		if (!hubRoot) setPanelIndex(isAuthenticated ? PANELS.BROWSE : PANELS.LOGIN);
		else if (!isAuthenticated && !hubShell) setPanelIndex(PANELS.LOGIN);
	}, [panelIndex, hubRoot, isAuthenticated, hubShell]);

	useEffect(() => {
		if (panelIndex !== PANELS.HUB) {
			setHubError(null);
			setHubLeaving(false);
			setHubMode(null);
		}
	}, [panelIndex]);

	// Back at the hub never closes the app, so Settings offers the way out while the hub is on.
	// The exit dialog asks first, as Back on Home does with the hub off.
	useEffect(() => {
		const onExitRequest = () => {
			if (settings.exitConfirmation === false) {
				performAppCleanup();
				exitApp();
				return;
			}
			setShowSettingsPanel(false);
			setShowExitDialog(true);
		};
		window.addEventListener('moonfin:exitApp', onExitRequest);
		return () => window.removeEventListener('moonfin:exitApp', onExitRequest);
	}, [settings.exitConfirmation, performAppCleanup]);

	const handlePinInputChange = useCallback((e) => {
		const nextValue = String(e.target.value || '').replace(/\D/g, '').slice(0, 4);
		setPinCodeInput(nextValue);
		if (pinCodeError) {
			setPinCodeError('');
		}
	}, [pinCodeError]);

	const handlePinSubmit = useCallback(async () => {
		if (pinVerifying || !pinSession) return;
		const session = pinSession;
		const before = latestSignInPin();
		setPinVerifying(true);
		const result = await verifySignInPin(before, pinCodeInput, pinAccount);
		setPinVerifying(false);
		if (result.record !== before) saveSignInPin(result.record);
		setPinCodeInput('');
		if (result.outcome === PIN_ACCEPTED) {
			setPinCodeError('');
			setPinPassed(session);
			return;
		}
		setPinCodeError(signInPinMessage(result));
		Spotlight.focus('[data-spotlight-id="app-pin-input"]');
	}, [pinVerifying, pinSession, pinCodeInput, pinAccount, latestSignInPin, saveSignInPin]);

	// Right after signing in with the password or Quick Connect the PIN just clears. Otherwise the
	// account goes back to its sign in, and the PIN clears once that proves who it is.
	const handleForgotPin = useCallback(async () => {
		if (pinVerifying || !pinSession) return;
		if (pinProofRef.current.session === pinSession && pinProofRef.current.proved) {
			const session = pinSession;
			setPinVerifying(true);
			const outcome = await resetForgottenPin(latestSignInPin(), pinAccount, userId);
			setPinVerifying(false);
			if (outcome.record) {
				saveSignInPin(outcome.record);
				setPinPassed(session);
			} else {
				setPinCodeError(outcome.refused);
			}
			return;
		}
		markPinForgotten(pinAccount?.serverUrl, userId, user?.Name);
		leaveSession();
		setPanelHistory([]);
		setPanelIndex(PANELS.LOGIN);
	}, [pinVerifying, pinSession, pinAccount, userId, user, latestSignInPin, saveSignInPin, leaveSession]);

	const handlePinInputKeyDown = useCallback((e) => {
		const code = e.keyCode || e.which;
		if (code === 13 || e.key === 'Enter') {
			e.preventDefault();
			handlePinSubmit();
		}
	}, [handlePinSubmit]);

	// Stored settings have to be in before anything renders, because
	// pinCodeProtection reads as off until then and a protected profile would
	// come up unlocked.
	if (isLoading || !authChecked || !settingsLoaded) {
		return (
			<div className={css.loading}>
				<LoadingSpinner />
			</div>
		);
	}

	if (timesUp) {
		return (
			<div className={css.app} {...props}>
				<TimesUp
					nextAccess={nextAccess}
					now={shiftedNow(settings.timeOffsetHours)}
					clockDisplay={settings.clockDisplay}
					onSwitchUser={handleTimesUpSwitchUser}
				/>
			</div>
		);
	}

	if (isPinChecking) {
		return (
			<div className={css.loading}>
				<LoadingSpinner />
			</div>
		);
	}

	if (isPinGateActive) {
		return (
			<div className={css.app} {...props}>
				<div className={css.pinGate}>
					<div className={css.pinCard}>
						<h2 className={css.pinTitle}>{$L('Enter PIN')}</h2>
						<p className={css.pinSubtitle}>{$L('This profile is protected by a 4-digit PIN.')}</p>
						<SpottableInput
							className={css.pinInput}
							type='password'
							purpose='numeric'
							value={pinCodeInput}
							onChange={handlePinInputChange}
							onKeyDown={handlePinInputKeyDown}
							maxLength={4}
							placeholder={$L('4 digits')}
							spotlightId='app-pin-input'
						/>
						{pinCodeError && <div className={css.pinError}>{pinCodeError}</div>}
						<div className={css.pinActions}>
							<SpottableButton
								className={css.pinButton}
								onClick={handlePinSubmit}
								spotlightId='app-pin-submit'
							>
								{$L('Unlock')}
							</SpottableButton>
							<SpottableButton
								className={`${css.pinButton} ${css.pinButtonQuiet}`}
								onClick={handleForgotPin}
								spotlightId='app-pin-forgot'
							>
								{$L('Forgot PIN?')}
							</SpottableButton>
						</div>
					</div>
				</div>
				<TVKeyboard />
			</div>
		);
	}

	// The wizard owns the whole screen the way the PIN gate does, so nothing
	// behind it can take focus until it finishes.
	if (setupWizardActive) {
		return (
			<div className={css.app} {...props}>
				<Suspense fallback={<div className={css.loading}><LoadingSpinner /></div>}>
					<SetupWizard onDone={handleSetupWizardDone} backHandlerRef={setupWizardBackRef} />
				</Suspense>
			</div>
		);
	}

	const getActiveView = () => {
		switch (panelIndex) {
			case PANELS.BROWSE: return 'home';
			case PANELS.SEARCH: return 'search';
			case PANELS.SETTINGS: return 'settings';
			case PANELS.FAVORITES: return 'favorites';
			case PANELS.GENRES: return 'genres';
			case PANELS.SEERR_DISCOVER:
			case PANELS.SEERR_REQUESTS:
			case PANELS.SEERR_BROWSE:
			case PANELS.SEERR_PERSON:
				return 'discover';
			case PANELS.LIBRARY: return selectedLibrary?.Id || '';
			default: return '';
		}
	};

	const hasLiveTv = libraries.some(isLiveTvLibrary);

	const showNavBar = panelIndex !== PANELS.LOGIN &&
		!(rootHidden && atRoot) &&
		panelIndex !== PANELS.HUB &&
		panelIndex !== PANELS.PLAYER &&
		panelIndex !== PANELS.YOUTUBE &&
		panelIndex !== PANELS.GAME_PLAYER &&
		panelIndex !== PANELS.GAMES &&
		panelIndex !== PANELS.GAME_SYSTEM &&
		panelIndex !== PANELS.GAME_DETAILS &&
		panelIndex !== PANELS.LIBRARY &&
		panelIndex !== PANELS.LIVETV &&
		panelIndex !== PANELS.RECORDINGS &&
		panelIndex !== PANELS.ADD_SERVER &&
		panelIndex !== PANELS.ADD_USER &&
		panelIndex !== PANELS.GENRES &&
		panelIndex !== PANELS.FAVORITES &&
		panelIndex !== PANELS.SEERR_BROWSE &&
		!(panelIndex === PANELS.DETAILS && ['Playlist', 'MusicAlbum', 'MusicArtist'].includes(selectedItem?.Type));

	return (
		<div className={css.app} {...props}>
			{rootHidden && atRoot && !overlayOpen && <div className={css.loading}><LoadingSpinner /></div>}
			{showNavBar && settings.navbarPosition === 'left' ? (
				<Sidebar
					libraries={libraries}
					hasLiveTv={hasLiveTv}
					onHome={handleNavHome}
					onSearch={handleOpenSearch}
					onShuffle={handleShuffle}
					onGenres={handleOpenGenres}
					onFavorites={handleOpenFavorites}
					onLiveTv={handleOpenLiveTv}
					onDiscover={handleOpenSeerr}
					onSyncPlay={settings.syncplayEnabled !== false ? openSyncPlay : undefined}
					onSettings={handleOpenSettings}
					onSelectLibrary={handleSelectLibrary}
					onUserMenu={handleOpenAccountModal}
					onMessages={handleOpenServerMessages}
					onFriends={handleOpenFriends}
					music={navMusic}
					onOpenMusic={handleOpenMusic}
					hideForTrailer={trailerHidesChrome}
				/>
			) : showNavBar ? (
				<NavBar
					activeView={getActiveView()}
					libraries={libraries}
					hasLiveTv={hasLiveTv}
					onHome={handleNavHome}
					onSearch={handleOpenSearch}
					onShuffle={handleShuffle}
					onGenres={handleOpenGenres}
					onFavorites={handleOpenFavorites}
					onLiveTv={handleOpenLiveTv}
					onDiscover={handleOpenSeerr}
					onSyncPlay={settings.syncplayEnabled !== false ? openSyncPlay : undefined}
					onSettings={handleOpenSettings}
					onSelectLibrary={handleSelectLibrary}
					onUserMenu={handleOpenAccountModal}
					onMessages={handleOpenServerMessages}
					onFriends={handleOpenFriends}
					music={navMusic}
					onOpenMusic={handleOpenMusic}
					hideForTrailer={trailerHidesChrome || detailsHidesNavbar}
				/>
			) : null}
			<ItemMenuProvider onPlay={handlePlayFromMenu} onOpenItem={handleSelectItem} backRef={itemMenuBackRef}>
				<Suspense fallback={<PanelLoader />}>
					<Panels index={panelIndex} noCloseButton noAnimation>
						<Panel>
							<Login onLoggedIn={handleLoggedIn} backHandlerRef={backHandlerRef} />
						</Panel>
						{/* Home's place in the panel order, it's drawn by the layer after the panels. */}
						<Panel />
						<Panel>
							{panelIndex === PANELS.DETAILS && (
								<Details
									itemId={selectedItem?.Id}
									initialItem={selectedItem}
									onPlay={handlePlay}
									onSelectItem={handleSelectItem}
									onSelectPerson={handleSelectPerson}
									onSelectStudio={handleSelectStudio}
									onItemDeleted={handleBack}
									autoPlay={detailsAutoPlay}
									onAutoPlayed={handleAutoPlayed}
									seerrNav={seerrNav}
									backHandlerRef={backHandlerRef}
							/>
							)}
						</Panel>
						<Panel>
							{panelIndex === PANELS.LIBRARY && (
								<Library
								library={selectedLibrary}
								genreFilter={genreFilter}
								studioFilter={studioFilter}
								onSelectItem={handleSelectItem}
								onViewPhoto={handleViewPhoto}
								onHome={handleHome}
								onPlay={handlePlay}
								onSearch={handleOpenSearch}
									backHandlerRef={backHandlerRef}
							/>
							)}
						</Panel>
						<Panel>
							{panelIndex === PANELS.SEARCH && (
								<Search remoteSearch={remoteSearch} musicBar={backgroundMusic} onSelectItem={handleSelectItem} onSelectSeerrItem={handleSelectSeerrItem} onSelectPerson={handleSelectPerson} onSelectGame={handleSelectGame} onPlayChannel={handlePlayChannel} />
							)}
						</Panel>
						<Panel>
							{panelIndex === PANELS.SETTINGS && (
								<Settings
									onBack={handleBack}
									onLibrariesChanged={fetchLibraries}
									onRunSetupWizard={handleRunSetupWizard}
									onSelectItem={handleSelectItemFromSettings}
									hasLiveTv={hasLiveTv}
								/>
							)}
						</Panel>
						{/* The player's place in the panel order. It's drawn after the panels so music can keep playing behind them. */}
						<Panel />
						<Panel>
							{panelIndex === PANELS.FAVORITES && (
								<Favorites onSelectItem={handleSelectItem} onSelectPerson={handleSelectPerson} onHome={handleHome} backHandlerRef={backHandlerRef} />
							)}
						</Panel>
						<Panel>
							{panelIndex === PANELS.GENRES && (
								<Genres onSelectGenre={handleSelectGenre} onHome={handleHome} backHandlerRef={backHandlerRef} />
							)}
						</Panel>
						<Panel>
							{panelIndex === PANELS.LIVETV && (
								<LiveTV onPlayChannel={handlePlayChannel} onRecordings={handleOpenRecordings} backHandlerRef={backHandlerRef} />
							)}
						</Panel>
						<Panel>
							{panelIndex === PANELS.SEERR_DISCOVER && (
								<SeerrDiscover
									backHandlerRef={backHandlerRef}
									onSelectItem={handleSelectSeerrItem}
									onSelectGenre={handleSelectSeerrGenre}
									onSelectStudio={handleSelectSeerrStudio}
									onSelectNetwork={handleSelectSeerrNetwork}
									onOpenRequests={handleOpenSeerrRequests}
									onOpenSearch={handleOpenSearch}
									onOpenShortcut={handleOpenSeerrShortcut}
								/>
							)}
						</Panel>
						<Panel>
							{panelIndex === PANELS.SEERR_REQUESTS && (
								<SeerrRequests
									onSelectItem={handleSelectSeerrItem}
									onClose={handleBack}
									initialTab={seerrRequestsTab}
									backHandlerRef={backHandlerRef}
								/>
							)}
						</Panel>
						<Panel>
							{panelIndex === PANELS.GENRE_BROWSE && (
								<GenreBrowse
									genre={selectedGenre}
									onSelectItem={handleSelectItem}
								backHandlerRef={backHandlerRef}
							/>
							)}
						</Panel>
						<Panel>
							{panelIndex === PANELS.RECORDINGS && (
								<Recordings onPlayRecording={handlePlayRecording} onBack={handleBack} backHandlerRef={backHandlerRef} />
							)}
						</Panel>
						<Panel>
							{panelIndex === PANELS.SEERR_BROWSE && (
								<SeerrBrowse
									browseType={seerrBrowse?.browseType}
									item={seerrBrowse?.item}
									mediaType={seerrBrowse?.mediaType}
									onSelectItem={handleSelectSeerrItem}
									onHome={handleHome}
								backHandlerRef={backHandlerRef}
							/>
							)}
						</Panel>
						<Panel>
							{panelIndex === PANELS.SEERR_PERSON && (
								<SeerrPerson
									personId={seerrPerson?.id}
									personName={seerrPerson?.name}
									onSelectItem={handleSelectSeerrItem}
									onBack={handleBack}
								/>
							)}
						</Panel>
						<Panel>
							{panelIndex === PANELS.ADD_SERVER && (
								<Login
									onLoggedIn={handleLoggedIn}
									onServerAdded={handleServerAdded}
									backHandlerRef={backHandlerRef}
									isAddingServer
								/>
							)}
						</Panel>
						<Panel>
							{panelIndex === PANELS.ADD_USER && (
								<Login
									onLoggedIn={handleLoggedIn}
									onServerAdded={handleServerAdded}
									backHandlerRef={backHandlerRef}
									isAddingUser
									currentServerUrl={serverUrl}
									currentServerName={serverName}
								/>
							)}
						</Panel>
						<Panel>
							{panelIndex === PANELS.GAMES && (
								<Games
									library={selectedGameLibrary}
									onSelectSystem={handleSelectGameSystem}
									onHome={handleHome}
									backHandlerRef={backHandlerRef}
								/>
							)}
						</Panel>
						<Panel>
							{panelIndex === PANELS.GAME_DETAILS && (
								<GameDetails
									library={selectedGameLibrary}
									gameId={selectedGame?.id}
									initialGame={selectedGame}
									onPlay={handlePlayGame}
									onSelectGame={handleSelectGame}
									backHandlerRef={backHandlerRef}
								/>
							)}
						</Panel>
						<Panel>
							{panelIndex === PANELS.GAME_PLAYER && selectedGame && (
								<GamePlayer
									library={selectedGameLibrary}
									game={selectedGame}
									startFresh={gameStartFresh}
									onBack={handleBack}
									backHandlerRef={backHandlerRef}
								/>
							)}
						</Panel>
						{/* Panels renders only children[panelIndex], so every Panel's position
						    here has to match its PANELS value and a new one goes on the end. */}
						<Panel>
							{panelIndex === PANELS.SEERR_COLLECTION && (
								<SeerrCollection
									collectionId={seerrCollection?.collectionId}
									onSelectItem={handleSelectSeerrItem}
									backHandlerRef={backHandlerRef}
								/>
							)}
						</Panel>
						<Panel>
							{panelIndex === PANELS.GAME_SYSTEM && (
								<GameSystem
									library={selectedGameLibrary}
									system={selectedGameSystem}
									onSelectGame={handleSelectGame}
									onBack={handleBack}
									backHandlerRef={backHandlerRef}
								/>
							)}
						</Panel>
						<Panel>
							{!rootHidden && panelIndex === PANELS.HUB && (
								<HubBoundary onFail={handleHubFailed}>
									<TVHub
										active={hubActive}
										settings={settings}
										updateSetting={updateHubSetting}
										rows={hubRows}
										onAction={handleHubAction}
										shell={hubShellShown}
										leaving={hubLeaving}
										error={hubError}
										registerKeyHandler={registerHubKeyHandler}
										notice={noticeShown ? hubNotice : null}
										onModeChange={setHubMode}
										resetToken={hubResetToken}
									/>
								</HubBoundary>
							)}
						</Panel>
						{/* The YouTube player's place, drawn after the panels like the player. */}
						<Panel />
					</Panels>
				</Suspense>
				{/* Its own boundary, so a screen loading for the first time can't swap out music playing behind it. */}
				<Suspense fallback={<PanelLoader />}>
					{playingItem && (panelIndex === PANELS.PLAYER || backgroundMusic) && (
						<Player
							item={playingItem}
							resume={isResume}
							initialMediaSourceId={playbackOptions?.mediaSourceId}
							initialAudioIndex={playbackOptions?.audioStreamIndex}
							initialSubtitleIndex={playbackOptions?.subtitleStreamIndex}
							initialStartPositionTicks={playbackOptions?.startPositionTicks}
							initialQuality={playbackOptions?.forceBitrate}
							forceTranscode={playbackOptions?.forceTranscode}
							audioPlaylist={playbackOptions?.audioPlaylist}
							videoQueue={playbackOptions?.videoQueue}
							liveTvChannels={playbackOptions?.liveTvChannels}
							background={backgroundMusic}
							onBackground={handlePlayerBackground}
							onEnded={handlePlayerEnd}
							onBack={handlePlayerEnd}
							onGuide={handlePlayerGuide}
							onHome={handlePlayerHome}
							onPlayNext={handlePlayNext}
							onSelectPerson={handleSelectPersonFromPlayer}
							onPausedChange={setIsPlayerPaused}
							kickoff={kickoffArmed}
							onKickoff={handlePlayerKickoff}
							onKickoffDismiss={dismissHubNotice}
							onKickoffSwitchChange={setPlayerKickoffSwitch}
						/>
					)}
					{panelIndex === PANELS.YOUTUBE && youTube && (
						<YouTubePlayer
							key={youTube.key}
							videoId={youTube.videoId}
							startSeconds={youTube.startSeconds}
							seekStep={settings.seekStep}
							onClose={handleBack}
						/>
					)}
				</Suspense>
				{/* Covered screens hide Home rather than unmount it, so going back is instant and lands on
				the same card. It's let go at sign in and during playback, which wants the memory. */}
				{!rootHidden && panelIndex !== PANELS.LOGIN && panelIndex !== PANELS.PLAYER && panelIndex !== PANELS.GAME_PLAYER &&
					panelIndex !== PANELS.YOUTUBE && (!hubRoot || browseSeen || panelIndex === PANELS.BROWSE) && (
					<HomeLayer style={panelIndex === PANELS.BROWSE ? null : hiddenStyle}>
						<Browse
							onSelectItem={handleSelectItem}
							onSelectLibrary={handleSelectLibrary}
							onOpenRecordings={handleOpenRecordings}
							onPlayRecording={handlePlayRecording}
							onSelectGenre={handleSelectGenreFromBrowse}
							onSelectSeerrItem={handleSelectSeerrItem}
							onSelectSeerrGenre={handleSelectSeerrGenre}
							onSelectSeerrStudio={handleSelectSeerrStudio}
							onSelectSeerrNetwork={handleSelectSeerrNetwork}
							onOpenSeerrShortcut={handleOpenSeerrShortcut}
							isVisible={panelIndex === PANELS.BROWSE && !showSettingsPanel}
							backHandlerRef={backHandlerRef}
							onFocusItemThemeMusic={backgroundMusic ? undefined : themeMusic.playThemeMusicDelayed}
							onBlurItemThemeMusic={themeMusic.cancelDelayed}
							onLeaveThemeMusic={themeMusic.stopThemeMusic}
							onHoldThemeMusic={themeMusic.holdThemeMusic}
							trailerHidesChrome={trailerHidesChrome}
						/>
					</HomeLayer>
				)}
				{/* After the panels and Home and before the dialogs, which is how a press tells which side of
				it focus is on. */}
				<div ref={quickLookLayerRef} onFocus={handleQuickLookFocus}>
					{quickLookShown && (
						<Suspense fallback={null}>
							<Details
								key={quickLook.item.Id}
								quickLook
								itemId={quickLook.item.Id}
								initialItem={quickLook.item}
								onPlay={handlePlay}
								onSelectItem={handleSelectItem}
								onSelectPerson={handleSelectPerson}
								onSelectStudio={handleSelectStudio}
								onItemDeleted={closeQuickLook}
								autoPlay={quickLook.autoPlay}
								onAutoPlayed={handleQuickLookAutoPlayed}
								seerrNav={seerrNav}
								backHandlerRef={quickLookBackRef}
								onOpenFullPage={handleQuickLookFullPage}
								onClose={closeQuickLook}
							/>
						</Suspense>
					)}
				</div>
			</ItemMenuProvider>
			<AccountModal
				open={showAccountModal}
				onClose={handleCloseAccountModal}
				onLogout={handleSwitchUser}
				onAddServer={handleAddServer}
				onAddUser={handleAddUser}
			/>
			<ExitDialog
				open={showExitDialog}
				onCancel={handleCancelExitDialog}
				onExit={performAppCleanup}
			/>
			<SyncPlayDialog
				open={syncPlayDialogOpen}
				onClose={closeSyncPlay}
				playingItemId={panelIndex === PANELS.PLAYER ? playingItem?.Id : null}
				onWatch={playSyncPlayItem}
			/>
			<ShuffleOverlay
				open={showShuffleOverlay}
				onClose={handleCloseShuffleOverlay}
				onSelectItem={handleSelectItem}
				api={api}
				unifiedMode={unifiedMode}
				contentType={settings.shuffleContentType || 'both'}
				serverUrl={serverUrl}
				accessToken={accessToken}
				originSpotlightId={shuffleOriginSpotlightId}
			/>
			<UpdateNotification
				updateInfo={updateInfo}
				formattedNotes={formattedNotes}
				onDismiss={dismissUpdate}
			/>
			<SeerrNotificationToast
				notification={streamNotification}
				onDismiss={dismissStreamNotification}
			/>
			<SeerrNotificationToast
				notification={remoteMessage}
				onDismiss={clearRemoteMessage}
			/>
			<SeerrNotificationToast
				notification={badgeToasts[0] || null}
				onDismiss={showNextBadgeToast}
			/>
			<SeerrNotificationToast
				notification={chatToast}
				onDismiss={shownIncomingMessage}
			/>
			<ServerMessagesDialog
				open={showServerMessages}
				onClose={handleCloseServerMessages}
				backHandlerRef={serverMessagesBackRef}
			/>
			{photoViewerItem && (
				<PhotoViewer
					item={photoViewerItem}
					items={photoViewerItems}
					serverUrl={serverUrl}
					onClose={handleClosePhotoViewer}
				/>
			)}
			{BookReader && (
				<BookReader
					item={reading.item}
					archive={reading.reader.archive}
					serverUrl={serverUrl}
					accessToken={accessToken}
					onClose={handleCloseReader}
				/>
			)}
			<AdminMessageDialog
				open={!!unreadableBook}
				title={$L('This book can\'t be read here')}
				message={unreadableBook?.ext
					? $L('{format} books need a newer TV. Read this one in Moonfin on a phone, tablet or computer.').replace('{format}', unreadableBook.ext.toUpperCase())
					: $L('This TV can\'t read books in this format. Read this one in Moonfin on a phone, tablet or computer.')}
				onDismiss={handleCloseUnreadableBook}
			/>
			<Screensaver
				visible={showScreensaver}
				backdrop={settings.screensaverBackdrop || 'library'}
				component={settings.screensaverComponent || 'none'}
				movement={settings.screensaverMovement || 'moderate'}
				position={settings.screensaverPosition || 'middle'}
				size={settings.screensaverSize || 'medium'}
				contentType={settings.screensaverContentType || 'both'}
				libraryIds={settings.screensaverLibraryIds}
				collectionIds={settings.screensaverCollectionIds}
				excludedGenres={settings.screensaverExcludedGenres}
				dimmingLevel={settings.screensaverDimmingLevel}
				clockDisplay={settings.clockDisplay}
				timeOffsetHours={settings.timeOffsetHours}
				maxRating={settings.screensaverAgeFilter ? settings.screensaverMaxRating : null}
				onDismiss={dismissScreensaver}
				serverUrl={serverUrl}
			/>
			{/* Home only, and unmounted under the screensaver and the full screen overlays so it
			never keeps animating behind them. */}
			{!rootHidden && panelIndex === PANELS.BROWSE && !showScreensaver && !showShuffleOverlay &&
				!photoViewerItem && !reading && (
				<SeasonalTheme theme={settings.seasonalTheme} density={settings.seasonalDensity} follower={settings.seasonalFollower} />
			)}
			{/* The notice never takes focus. The hub and the player read OK for it where it offers OK. */}
			{noticeShown && <KickoffNotice notice={hubNotice} canSwitch={noticeCanSwitch} />}
			<NoConnection />
			<RemoteHelp />
			{connectionState !== 'connected' && isAuthenticated && (
				<div className={css.connectionBanner}>
					<span>{connectionState === 'reconnecting' ? $L('Reconnecting to server...') : $L('Lost connection to server')}</span>
					{connectionState === 'disconnected' && (
						<button className={css.retryButton} onClick={handleRetryConnection}>{$L('Retry')}</button>
					)}
				</div>
			)}
			{showSettingsPanel && (
				<SettingsPanel
					initialView={settingsInitialView}
					onClose={handleCloseSettingsPanel}
					onLibrariesChanged={fetchLibraries}
					onRunSetupWizard={handleRunSetupWizard}
					onSelectItem={handleSelectItemFromSettings}
					hasLiveTv={hasLiveTv}
				/>
			)}
			<TVKeyboard />
		</div>
	);
};

let storedLocale = 'en-US';
try {
	const bootLocale = localStorage.getItem('moonfin_uiLanguage');
	if (bootLocale) {
		storedLocale = bootLocale;
	} else {
		const stored = JSON.parse(localStorage.getItem('moonfin_settings') || '{}');
		storedLocale = stored.uiLanguage || 'en-US';
	}
} catch (e) { /* use default */ }

// Pre-populate ilib.data with the locale strings so loadData() finds them cached
// and skips synchronous XHR, which fails silently on Tizen. Only the locale the
// app boots into is fetched, since a language change reloads the app and bundling
// every locale eagerly would add megabytes to main.js. ilib keys use underscores
// and path segments, so pt-BR becomes strings_pt_BR.
// Only the bundler offers require.context: under Jest there is no locale to preload.
let localeContext = null;
try {
	localeContext = require.context('../../resources', true, /^\.[\/][^/]+\/strings\.json$/, 'lazy');
} catch (e) { /* not bundled */ }

// ilib merges root, then language, then language-region, so a regional locale
// needs its base language loaded alongside it for anything the region file
// leaves out.
const localeChain = (locale) => {
	const [language, region] = String(locale || '').split('-');
	if (!language) return [];
	return region ? [language, language + '-' + region] : [language];
};

export const localeStringsReady = Promise.all(
	localeChain(storedLocale).map((dir) => {
		const key = './' + dir + '/strings.json';
		if (!localeContext || localeContext.keys().indexOf(key) === -1) return null;
		return localeContext(key).then((strings) => {
			ilib.data['strings_' + dir.replace('-', '_')] = strings.default || strings;
		}, () => {
			// A missing chunk just means that locale falls back to English.
		});
	})
);

const AppBase = (props) => (
	<SettingsProvider>
		<AuthProvider>
			<SeerrProvider>
				<AchievementsProvider>
					<ServerMessagesProvider>
						<SyncPlayProvider>
							<AppContent {...props} />
						</SyncPlayProvider>
					</ServerMessagesProvider>
				</AchievementsProvider>
			</SeerrProvider>
		</AuthProvider>
	</SettingsProvider>
);

// The app below its providers, for tests that drive real dispatch with the providers mocked.
export {AppContent};

const AppThemed = ThemeDecorator(AppBase);
const App = (props) => <AppThemed {...props} locale={storedLocale} />;
export default App;
