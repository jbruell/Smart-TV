import {act, render, screen} from '@testing-library/react';

const mockAuth = {};
const mockSettingsCtx = {};
const mockPlayer = {props: null};
const mockGates = {pinEnabled: false, timesUp: false};
const mockExitApp = jest.fn();
const mockApp = {ref: null};
const mockYouTube = {props: null, mounts: 0};
const mockTimer = {enabled: null, dismiss: jest.fn()};
const mockSettingsPanel = {onClose: null};
const mockWizard = {run: false, done: null};
const mockBrowse = {mounts: 0};
const mockReleasePlayer = jest.fn(() => Promise.resolve());
const mockTizen = {on: false};
const mockSmartHub = {
	update: jest.fn(), tile: null,
	read: () => mockSmartHub.tile && window.dispatchEvent(new window.CustomEvent('moonfin:deepLink', {detail: mockSmartHub.tile}))
};

jest.mock('react/jsx-dev-runtime', () => {
	const React = require('react');
	return {jsxDEV: (type, props, elementKey, staticChildren) => {
		const config = elementKey === undefined ? props : {...props, key: elementKey};
		return staticChildren && Array.isArray(props.children)
			? React.createElement(type, config, ...props.children)
			: React.createElement(type, config);
	}};
});
jest.mock('@enact/i18n/$L', () => (text) => text);
jest.mock('@enact/sandstone/ThemeDecorator', () => (C) => C);
jest.mock('@enact/sandstone/Panels', () => ({
	Panels: ({children}) => children,
	Panel: ({children}) => children || null
}));
jest.mock('@enact/spotlight', () => ({
	getPointerMode: () => false, setPointerMode: () => {}, focus: () => true, getCurrent: () => null,
	pause: () => {}, resume: () => {}, setActiveContainer: () => {}
}));
jest.mock('@enact/spotlight/Spottable', () => (type) => {
	const React = require('react');
	return (props) => {
		const rest = {...props};
		delete rest.spotlightId;
		delete rest.spotlightDisabled;
		return React.createElement(type, rest);
	};
});
jest.mock('@enact/spotlight/SpotlightContainerDecorator', () => (config, type) => type);

jest.mock('../context/AuthContext', () => ({AuthProvider: ({children}) => children, takeHouseholdPick: () => false, useAuth: () => mockAuth}));
jest.mock('../context/SettingsContext', () => ({SettingsProvider: ({children}) => children, useSettings: () => mockSettingsCtx}));
jest.mock('../context/SeerrContext', () => ({SeerrProvider: ({children}) => children, useSeerr: () => ({})}));
jest.mock('../context/AchievementsContext', () => ({AchievementsProvider: ({children}) => children, useAchievements: () => ({unlocks: null, clearUnlocks: () => {}, incomingMessages: []})}));
jest.mock('../context/ServerMessagesContext', () => ({ServerMessagesProvider: ({children}) => children, useServerMessages: () => ({pendingPopups: []})}));
jest.mock('../context/SyncPlayContext', () => ({SyncPlayProvider: ({children}) => children, useSyncPlay: () => ({isDialogOpen: false, isInGroup: false})}));

jest.mock('../hooks/useVersionCheck', () => ({useVersionCheck: () => ({updateInfo: null})}));
jest.mock('../hooks/useInactivityTimer', () => (timeout, enabled) => {
	mockTimer.enabled = enabled;
	return {isInactive: false, dismiss: mockTimer.dismiss, wake: () => {}};
});
jest.mock('../hooks/useSignInPin', () => () => ({
	userId: 'u1', record: null, account: null, latest: () => null, save: () => {}
}));
jest.mock('../hooks/useThemeMusic', () => {
	const music = new Proxy({}, {get: () => () => {}});
	return {useThemeMusic: () => music};
});
jest.mock('../hooks/useAccessSchedule', () => ({useAccessSchedule: () => ({blocked: mockGates.timesUp, nextAccess: null, recheck: () => {}})}));
jest.mock('../utils/signInPin', () => ({
	PIN_ACCEPTED: 'ok',
	isSignInPinEnabled: () => mockGates.pinEnabled,
	markPinForgotten: () => {}, refreshSignInPin: (record) => Promise.resolve(record), resetForgottenPin: () => Promise.resolve({}),
	signInPinMessage: () => '', takeForgottenPin: () => false, takeProvedSignIn: () => false, verifySignInPin: () => Promise.resolve('no')
}));

jest.mock('../services/connectionPool', () => ({getLibrariesFromAllServers: () => Promise.resolve([])}));
jest.mock('../services/jellyfinApi', () => ({
	clearAccessDenied: () => {}, getApiKey: () => '', getAuthHeader: () => '', getServerType: () => 'jellyfin',
	getServerUrl: () => 'http://server', getUserId: () => 'u1', onForbidden: () => () => {}
}));
jest.mock('../services/parentalControls', () => ({
	adoptLegacyBlockedRatings: () => {}, loadParentalControls: () => Promise.resolve(), parentalScopeKey: () => 'k',
	setParentalScope: () => {}, getBlockedRatings: () => []
}));
jest.mock('../services/blockedContentGate', () => ({isBlocked: () => Promise.resolve(false)}));
jest.mock('../services/incompleteRecordings', () => ({configureIncompleteRecordings: () => {}}));
jest.mock('../services/serverLogger', () => ({init: () => {}, setClientLogSupported: () => {}, setEnabled: () => {}, setRecording: () => {}}));
jest.mock('../services/remoteControl', () => ({
	releasePlayer: () => mockReleasePlayer(), runPlayerCommand: () => {}, setAppControls: (ref) => { mockApp.ref = ref; }
}));
jest.mock('../services/video', () => ({
	initVideo: () => Promise.resolve(), cleanupVideoElement: () => {}, setupVisibilityHandler: () => () => {},
	setupPlatformLifecycle: () => () => {}
}));
jest.mock('../services/multiServerManager', () => ({getActiveServer: () => Promise.resolve({serverId: 's1', userId: 'u1'})}));
jest.mock('../utils/appLifecycle', () => ({activateApp: () => {}, renewDevMode: () => {}, exitApp: () => mockExitApp()}));
jest.mock('../utils/setupWizardGate', () => ({shouldRun: () => mockWizard.run, beginRerun: () => {}}));
jest.mock('../utils/languagePrefSeed', () => ({seedLanguagePreferences: () => {}}));
jest.mock('../utils/gameLibrary', () => ({isGameLibrary: () => false, refreshGameLibraries: () => {}, resolveGameLibraryId: () => null}));
jest.mock('../utils/homeReady', () => ({afterHomeReady: () => Promise.resolve()}));
jest.mock('../theme/themeSpec', () => ({buildThemeCssVars: () => ({}), resolveFocusBorderColor: () => '#fff', toRgbTriplet: () => '0, 0, 0'}));
jest.mock('../theme/themeOverrides', () => ({applyThemeOverrides: () => {}}));
jest.mock('../theme/overlayColors', () => ({resolveOverlayColor: () => '#000'}));
jest.mock('@moonfin/platform-tizen/smarthub', () => ({
	runSmartViewUpdate: () => mockSmartHub.update(),
	handleDeepLink: () => mockSmartHub.read()
}));
jest.mock('@moonfin/platform-tizen/deviceProfile', () => ({detectTizenVersion: () => 4}));
jest.mock('../platform', () => ({isLegacyWebOS: () => false, isLegacyTizen: () => false, isVega: () => false, isXbox: () => false, isTizen: () => mockTizen.on, isWebOS: () => false, getPlatform: () => 'tizen'}));

function mockStub (name) {
	const Stub = () => <div data-testid={name} />;
	return {__esModule: true, default: Stub};
}
jest.mock('../components/AccountModal', () => mockStub('account'));
jest.mock('../components/AdminMessageDialog', () => mockStub('admin'));
jest.mock('../components/ComicViewer', () => mockStub('comic'));
jest.mock('../components/EpubReader', () => mockStub('epub'));
jest.mock('../components/PdfReader', () => mockStub('pdf'));
jest.mock('../components/ExitDialog', () => ({__esModule: true, default: ({open}) => (open ? <div data-testid="exit-dialog" /> : null)}));
jest.mock('../components/ItemContextMenu', () => ({ItemMenuProvider: ({children}) => children}));
jest.mock('../components/LoadingSpinner', () => mockStub('spinner'));
jest.mock('../components/NavBar', () => mockStub('navbar'));
jest.mock('../components/NoConnection/NoConnection', () => mockStub('noconn'));
jest.mock('../components/PhotoViewer', () => mockStub('photo'));
jest.mock('../components/RemoteHelp', () => mockStub('help'));
jest.mock('../components/Screensaver', () => mockStub('screensaver'));
jest.mock('../components/SeasonalTheme', () => mockStub('seasonal'));
jest.mock('../components/SeerrNotificationToast', () => mockStub('toast'));
jest.mock('../components/ServerMessagesDialog', () => mockStub('messages'));
jest.mock('../components/SettingsPanel', () => ({__esModule: true, default: ({onClose}) => {
	mockSettingsPanel.onClose = onClose;
	return <div data-testid="settingsPanel" />;
}}));
jest.mock('../components/ShuffleOverlay', () => mockStub('shuffle'));
jest.mock('../components/Sidebar', () => mockStub('sidebar'));
jest.mock('../components/SpottableInput/SpottableInput', () => mockStub('input'));
jest.mock('../components/SyncPlayDialog', () => mockStub('syncplay'));
jest.mock('../components/MergedCopyPicker', () => mockStub('copies'));
jest.mock('../components/WatchPartyDialog', () => mockStub('party'));
jest.mock('../components/WatchPartyDialog/WatchPartyLayer', () => mockStub('partyLayer'));
jest.mock('../hooks/useWatchParty', () => () => null);
jest.mock('../hooks/useWatchPartyRooms', () => ({onOpenWatchParties: () => () => {}, useWatchPartyBackend: () => ({backend: null, available: false}), useWatchTogetherReturn: () => {}}));
jest.mock('../services/siloWatchParty', () => ({watchParty: {onSessionChanged: () => {}}, isRoomPlaying: () => false}));
jest.mock('../services/serverShuffle', () => ({extendServerShuffle: () => Promise.resolve(null)}));
jest.mock('../services/mergedTitleReads', () => ({clearMergedTitleReads: () => {}, findEveryCopy: () => Promise.resolve([])}));
jest.mock('../services/notificationPrefs', () => ({syncNotificationPrefs: () => Promise.resolve()}));
jest.mock('../components/TimesUp/TimesUp', () => ({__esModule: true, default: () => <div data-testid="times-up" />}));
jest.mock('../components/TVKeyboard/TVKeyboard', () => mockStub('keyboard'));
jest.mock('../components/UpdateNotification', () => mockStub('update'));
jest.mock('../views/Login', () => mockStub('login'));
jest.mock('../views/Browse', () => ({__esModule: true, default: () => {
	mockBrowse.mounts++;
	return <div data-testid="browse" />;
}}));
jest.mock('../views/Library', () => mockStub('library'));
jest.mock('../views/SetupWizard', () => ({__esModule: true, default: ({onDone}) => {
	mockWizard.done = onDone;
	return <div data-testid="wizard" />;
}}));
jest.mock('../views/LiveTV', () => ({__esModule: true, default: () => <div data-testid="livetv" />}));
jest.mock('../views/Details', () => ({__esModule: true, default: ({itemId}) => <div data-testid="details" data-item={itemId} />}));
jest.mock('../views/Settings', () => mockStub('settings'));
jest.mock('../views/Search', () => mockStub('search'));
jest.mock('../views/Settings/achievements/achievementIcons', () => ({achievementIconPath: () => ''}));
jest.mock('../views/Player', () => ({
	__esModule: true,
	default: (props) => {
		mockPlayer.props = props;
		return <div data-testid="player" data-item={props.item?.Id} />;
	}
}));

jest.mock('../views/YouTubePlayer', () => {
	const {useEffect} = require('react');
	const YouTubePlayer = (props) => {
		mockYouTube.props = props;
		useEffect(() => { mockYouTube.mounts++; }, []);
		return <div data-testid="youtube" data-video={props.videoId} />;
	};
	return {__esModule: true, default: YouTubePlayer};
});

// After the mocks.
const {AppContent} = require('./App');
const {installRemoteHelpKeys} = require('../components/RemoteHelp/remoteHelpKeys');
const {defaultSettings} = require('../context/defaultSettings');
const {SETTINGS_SCHEMA} = require('../views/Settings/settingsSchema');

const key = (keyCode, type = 'keydown') => {
	const e = new window.KeyboardEvent(type, {keyCode, bubbles: true, cancelable: true});
	Object.defineProperty(e, 'keyCode', {get: () => keyCode});
	act(() => { window.dispatchEvent(e); });
	return e;
};
const BACK = 10009;
const EXIT = 10182;

const flush = async () => {
	await act(async () => {
		for (let i = 0; i < 5; i++) await Promise.resolve();
	});
};

const signIn = (overrides = {}) => Object.assign(mockAuth, {
	isAuthenticated: true, isLoading: false, logout: jest.fn(), serverUrl: 'http://server', serverName: 'S',
	api: {getUserConfiguration: () => Promise.resolve({}), getLibraries: () => Promise.resolve({Items: []})}, user: {Id: 'u1', ServerId: 's1', Policy: {}},
	hasMultipleServers: false, accessToken: 't', connectionState: 'online', revalidateSession: () => {},
	leaveSession: () => {}, serverType: 'jellyfin'
}, overrides);

const setSettings = (settings) => Object.assign(mockSettingsCtx, {
	settings: {exitConfirmation: true, ...settings},
	activeTheme: null, syncOnLogin: () => Promise.resolve(), updateSettings: jest.fn(), loaded: true
});

const onExit = jest.fn();
let view;
const mount = async (launch) => {
	view = render(<AppContent launch={launch} onExit={onExit} />);
	await flush();
	await flush();
};
const update = async (launch) => {
	view.rerender(<AppContent launch={launch} onExit={onExit} />);
	await flush();
	await flush();
};
const press = async (code) => {
	key(code);
	await flush();
};

beforeEach(() => {
	mockPlayer.props = null;
	mockYouTube.props = null;
	mockYouTube.mounts = 0;
	mockTimer.dismiss.mockClear();
	mockGates.pinEnabled = false;
	mockGates.timesUp = false;
	mockExitApp.mockClear();
	onExit.mockClear();
	mockTizen.on = false;
	mockSmartHub.tile = null;
	mockSmartHub.update.mockClear();
	mockWizard.run = false;
	mockBrowse.mounts = 0;
	mockReleasePlayer.mockClear();
	signIn();
	setSettings({});
});

const CHANNEL = {Id: 'c1', Name: 'One', Type: 'TvChannel'};
const LINEUP = [CHANNEL, {Id: 'c2', Name: 'Two', Type: 'TvChannel'}];
const TUNE = {type: 'channel', channel: CHANNEL, lineup: LINEUP};

const TILE = {id: 'm5', type: 'movie', serverId: 's1'};

// First in the file, since the tile of the start is read once for all mounts.
test('the full app alone opens the tile of the start once, and each later tile', async () => {
	mockTizen.on = true;
	mockSmartHub.tile = TILE;
	const mountAlone = async () => {
		view = render(<AppContent />);
		await flush();
		await flush();
	};
	await mountAlone();
	expect(screen.getByTestId('details').dataset.item).toBe('m5');
	view.unmount();
	await mountAlone();
	expect(screen.queryByTestId('details')).toBeNull();
	mockSmartHub.tile = {...TILE, id: 'm6'};
	await act(async () => { window.dispatchEvent(new window.Event('appcontrol')); });
	await flush();
	expect(screen.getByTestId('details').dataset.item).toBe('m6');
});

test('a channel opens in the player, and its end leaves the app without a look at Home', async () => {
	await mount(TUNE);
	expect(screen.getByTestId('player').dataset.item).toBe('c1');
	expect(mockPlayer.props.liveTvChannels).toEqual(LINEUP);
	expect(onExit).not.toHaveBeenCalled();
	await act(async () => mockPlayer.props.onEnded());
	await flush();
	expect(onExit).toHaveBeenCalledTimes(1);
	expect(screen.queryByTestId('browse')).toBeNull();
	expect(screen.queryByTestId('navbar')).toBeNull();
	expect(mockBrowse.mounts).toBe(0);
});

test('the player may take a channel with its lineup, and nothing takes the remote from an overlay', async () => {
	const overPlayer = {attach: jest.fn(), changed: jest.fn()};
	const withOver = () => <AppContent launch={TUNE} onExit={onExit} overPlayer={overPlayer} />;
	view = render(withOver());
	await flush();
	await flush();
	expect(mockPlayer.props.overPlayer).toBe(overPlayer);
	mockTimer.dismiss.mockClear();
	overPlayer.active();
	expect(mockTimer.dismiss).toHaveBeenCalledTimes(1);
	const other = {Id: 'c8', Name: 'Eight', Type: 'TvChannel'};
	await act(async () => mockPlayer.props.onPlayNext(other, {lineup: [other, CHANNEL]}));
	expect(mockPlayer.props).toMatchObject({item: other, liveTvChannels: [other, CHANNEL]});
	await act(async () => mockPlayer.props.onPlayNext(CHANNEL));
	expect(mockPlayer.props).toMatchObject({item: CHANNEL, liveTvChannels: [other, CHANNEL]});

	const remote = new window.EventTarget();
	installRemoteHelpKeys(remote);
	const pressHelp = () => act(async () => {
		remote.dispatchEvent(Object.assign(new window.Event('keydown'), {keyCode: 10146}));
	});
	await pressHelp();
	expect(mockPlayer.props.overPlayer).toBeNull();
	await pressHelp();
	expect(mockPlayer.props.overPlayer).toBe(overPlayer);
});

test('a profile that may not watch TV gets no channel from the lists over the player', async () => {
	const overPlayer = {attach: jest.fn(), changed: jest.fn()};
	setSettings({kidsModeEnabled: true});
	view = render(<AppContent launch={{type: 'play', item: {Id: 'm1', Type: 'Movie'}}} onExit={onExit} overPlayer={overPlayer} />);
	await flush();
	await flush();
	expect(mockPlayer.props.overPlayer).toBeNull();
	await act(async () => mockPlayer.props.onPlayNext(CHANNEL, {lineup: LINEUP}));
	expect(mockPlayer.props.item.Id).toBe('m1');
});

const renderAlone = async () => {
	view = render(<AppContent />);
	await flush();
};

test('a stored hubEnabled still starts on Home', async () => {
	setSettings({hubEnabled: true});
	await renderAlone();
	expect(screen.getByTestId('browse')).toBeTruthy();
});

test('without a launch RETURN on Home asks to exit', async () => {
	await renderAlone();
	await press(BACK);
	expect(screen.getByTestId('exit-dialog')).toBeTruthy();
	expect(mockExitApp).not.toHaveBeenCalled();
});

test('without confirmation RETURN on Home closes at once', async () => {
	setSettings({exitConfirmation: false});
	await renderAlone();
	await press(BACK);
	expect(mockExitApp).toHaveBeenCalledTimes(1);
	expect(screen.queryByTestId('exit-dialog')).toBeNull();
});

test('EXIT in a panel goes to Home', async () => {
	mockTizen.on = true;
	mockSmartHub.tile = {...TILE, id: 'm7'};
	await renderAlone();
	await act(async () => { window.dispatchEvent(new window.Event('appcontrol')); });
	await flush();
	expect(screen.getByTestId('details')).toBeTruthy();
	await press(EXIT);
	expect(screen.queryByTestId('details')).toBeNull();
	expect(screen.getByTestId('browse')).toBeTruthy();
	expect(screen.queryByTestId('exit-dialog')).toBeNull();
});

test('a movie starts where the launch says', async () => {
	await mount({type: 'play', item: {Id: 'm1', Type: 'Movie'}, resume: false, options: {startPositionTicks: 0}});
	expect(mockPlayer.props).toMatchObject({item: {Id: 'm1'}, resume: false, initialStartPositionTicks: 0});
});

test('the launch waits for the sign-in, the settings, the PIN and the wizard, and opens once', async () => {
	signIn({isAuthenticated: false, isLoading: true, user: null});
	mockSettingsCtx.loaded = false;
	mockGates.pinEnabled = true;
	mockWizard.run = true;
	await mount(TUNE);
	expect(screen.queryByTestId('player')).toBeNull();
	signIn();
	await update(TUNE);
	expect(screen.queryByTestId('player')).toBeNull();
	mockSettingsCtx.loaded = true;
	await update(TUNE);
	expect(screen.queryByTestId('player')).toBeNull();
	view.unmount();

	mockGates.pinEnabled = false;
	await mount(TUNE);
	expect(screen.getByTestId('wizard')).toBeTruthy();
	expect(screen.queryByTestId('player')).toBeNull();
	await act(async () => mockWizard.done());
	await flush();
	expect(screen.getByTestId('player')).toBeTruthy();
	expect(onExit).not.toHaveBeenCalled();
	await update({...TUNE});
	expect(screen.getAllByTestId('player')).toHaveLength(1);
});

test('outside the hours of the account nothing opens', async () => {
	mockGates.timesUp = true;
	await mount(TUNE);
	expect(screen.getByTestId('times-up')).toBeTruthy();
	expect(screen.queryByTestId('player')).toBeNull();
});

test('RETURN before the page is open leaves the app', async () => {
	signIn({isAuthenticated: false, isLoading: true, user: null});
	await mount(TUNE);
	await press(BACK);
	expect(onExit).toHaveBeenCalledTimes(1);
});

test.each(['library', 'search', 'now'])('the fast pages have their own page for "%s", so the app leaves at once', async (type) => {
	await mount({type, name: 'Anime'});
	expect(onExit).toHaveBeenCalledTimes(1);
	expect(mockBrowse.mounts).toBe(0);
});

test('settings leave when they close', async () => {
	await mount({type: 'settings'});
	expect(screen.getByTestId('settingsPanel')).toBeTruthy();
	expect(onExit).not.toHaveBeenCalled();
	await act(async () => mockSettingsPanel.onClose());
	await flush();
	expect(onExit).toHaveBeenCalledTimes(1);
});

test('a shared YouTube link plays, and closing it leaves', async () => {
	await mount({type: 'remote', name: 'playYouTube', args: [{videoId: 'dQw4w9WgXcQ', startSeconds: 7}]});
	expect(screen.getByTestId('youtube').dataset.video).toBe('dQw4w9WgXcQ');
	expect(onExit).not.toHaveBeenCalled();
	await act(async () => mockYouTube.props.onClose());
	await flush();
	expect(onExit).toHaveBeenCalledTimes(1);
});

test('after a sign-in the app gives way to the fast pages', async () => {
	signIn({isAuthenticated: false, user: null});
	await mount({type: 'login'});
	expect(screen.getByTestId('login')).toBeTruthy();
	expect(onExit).not.toHaveBeenCalled();
	signIn();
	await update({type: 'login'});
	expect(onExit).toHaveBeenCalledTimes(1);
});

test.each([
	['auto-login is off', {autoLoginBehavior: 'disabled'}],
	['every start asks for the sign-in', {alwaysAuthenticate: true}]
])('a channel from the fast pages does not ask for the sign-in again when %s', async (name, settings) => {
	setSettings(settings);
	signIn({isAuthenticated: false, user: null});
	mockAuth.switchUser = jest.fn(() => {
		signIn();
		return Promise.resolve(true);
	});
	view = render(<AppContent launch={TUNE} onExit={onExit} />);
	expect(screen.queryByTestId('login')).toBeNull();
	await flush();
	await flush();
	expect(mockAuth.switchUser.mock.calls).toEqual([['s1', 'u1']]);
	expect(screen.getByTestId('player').dataset.item).toBe('c1');
	signIn({isAuthenticated: false, user: null});
	await update(TUNE);
	expect(mockAuth.switchUser).toHaveBeenCalledTimes(1);
});

test('a refused sign-in is not used again', async () => {
	signIn({isAuthenticated: false, user: null, switchUser: jest.fn()});
	await mount(TUNE);
	expect(mockAuth.switchUser).not.toHaveBeenCalled();
	expect(screen.getByTestId('login')).toBeTruthy();
});

describe('Smart Hub', () => {
	test('a tile from the fast pages opens its title, and RETURN leaves', async () => {
		await mount({type: 'tile', tile: TILE});
		expect(screen.getByTestId('details').dataset.item).toBe('m5');
		await press(BACK);
		expect(onExit).toHaveBeenCalledTimes(1);
	});

	test('a tile of another server leaves at once', async () => {
		await mount({type: 'tile', tile: {...TILE, serverId: 's2'}});
		expect(screen.queryByTestId('details')).toBeNull();
		expect(onExit).toHaveBeenCalledTimes(1);
	});

	test('a tile event does not take the place of the launched channel', async () => {
		mockTizen.on = true;
		mockSmartHub.tile = TILE;
		await mount(TUNE);
		await act(async () => { window.dispatchEvent(new window.Event('appcontrol')); });
		await flush();
		expect(screen.getByTestId('player')).toBeTruthy();
		expect(screen.queryByTestId('details')).toBeNull();
	});

	test('the preview updates stop when the app closes, and many mounts share one interval', async () => {
		jest.useFakeTimers();
		mockTizen.on = true;
		await mount(TUNE);
		view.unmount();
		await mount(TUNE);
		const before = mockSmartHub.update.mock.calls.length;
		expect(before).toBeLessThanOrEqual(1);
		await act(async () => { await jest.advanceTimersByTimeAsync(10 * 60000); });
		expect(mockSmartHub.update).toHaveBeenCalledTimes(before + 1);
		view.unmount();
		await jest.advanceTimersByTimeAsync(60 * 60000);
		expect(mockSmartHub.update).toHaveBeenCalledTimes(before + 1);
		jest.useRealTimers();
	});
});

test('the fast start page is a Tizen setting that is on at first', () => {
	const rows = [];
	const walk = (node) => {
		if (!node || typeof node !== 'object') return;
		if (node.key === 'fastStart') rows.push(node);
		Object.values(node).forEach(walk);
	};
	walk(SETTINGS_SCHEMA);
	expect(rows).toHaveLength(1);
	expect(rows[0].label()).toBe('Fast start page');
	expect(rows[0].when({isTizen: true})).toBe(true);
	expect(rows[0].when({isTizen: false})).toBe(false);
	expect(defaultSettings.fastStart).toBe(true);
});

test('the wait for the sign-in is the loading page on Tizen and the spinner elsewhere', async () => {
	signIn({isLoading: true});
	mockTizen.on = true;
	await mount();
	expect(document.querySelector('[data-loading="page"]').textContent).toMatch(/^\d\d:\d\dLoading$/);
	mockTizen.on = false;
	await update();
	expect(document.querySelector('[data-loading]')).toBeNull();
	expect(screen.getByTestId('spinner')).not.toBeNull();
});

test('the start screen of a launch stands in for the loading page, but not for the PIN gate', async () => {
	mockTizen.on = true;
	const screenOfLaunch = document.createElement('div');
	screenOfLaunch.setAttribute('data-loading', 'live');
	signIn({isLoading: true});
	await mount({...TUNE, screen: screenOfLaunch});
	expect(screenOfLaunch.isConnected).toBe(true);
	expect(document.querySelector('[data-loading="page"]')).toBeNull();
	signIn();
	mockGates.pinEnabled = true;
	await update({...TUNE, screen: screenOfLaunch});
	expect(screenOfLaunch.isConnected).toBe(false);
});
