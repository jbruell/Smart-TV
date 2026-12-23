import {act, render, screen} from '@testing-library/react';

const mockAuth = {};
const mockSettingsCtx = {};
const mockHubData = {rows: [], notice: null, dismissNotice: jest.fn()};
const mockHub = {props: null, handler: null};
const mockPlayer = {props: null};
const mockGates = {pinEnabled: false, timesUp: false};
const mockExitApp = jest.fn();
const mockApp = {ref: null};
const mockYouTube = {props: null, mounts: 0};
const mockTimer = {enabled: null, dismiss: jest.fn()};
const mockMenu = {open: false};
const mockReleasePlayer = jest.fn(() => Promise.resolve());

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

jest.mock('../context/AuthContext', () => ({AuthProvider: ({children}) => children, useAuth: () => mockAuth}));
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
jest.mock('../services/multiServerManager', () => ({getActiveServer: () => Promise.resolve(null)}));
jest.mock('../services/tvHub', () => ({
	useTVHubData: () => mockHubData,
	KickoffNotice: jest.requireActual('../services/tvHub/KickoffNotice').KickoffNotice
}));
jest.mock('../utils/appLifecycle', () => ({activateApp: () => {}, exitApp: () => mockExitApp()}));
jest.mock('../utils/setupWizardGate', () => ({shouldRun: () => false, beginRerun: () => {}}));
jest.mock('../utils/languagePrefSeed', () => ({seedLanguagePreferences: () => {}}));
jest.mock('../utils/gameLibrary', () => ({isGameLibrary: () => false, refreshGameLibraries: () => {}, resolveGameLibraryId: () => null}));
jest.mock('../utils/homeReady', () => ({afterHomeReady: () => Promise.resolve()}));
jest.mock('../theme/themeSpec', () => ({buildThemeCssVars: () => ({}), resolveFocusBorderColor: () => '#fff', toRgbTriplet: () => '0, 0, 0'}));
jest.mock('../theme/themeOverrides', () => ({applyThemeOverrides: () => {}}));
jest.mock('../theme/overlayColors', () => ({resolveOverlayColor: () => '#000'}));
jest.mock('../platform', () => ({isTizen: () => false, isWebOS: () => false, getPlatform: () => 'tizen'}));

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
jest.mock('../components/ItemContextMenu', () => ({ItemMenuProvider: ({children, backRef}) => {
	backRef.current = () => {
		const open = mockMenu.open;
		mockMenu.open = false;
		return open;
	};
	return children;
}}));
jest.mock('../components/LoadingSpinner', () => mockStub('spinner'));
jest.mock('../components/NavBar', () => mockStub('navbar'));
jest.mock('../components/NoConnection/NoConnection', () => mockStub('noconn'));
jest.mock('../components/PhotoViewer', () => mockStub('photo'));
jest.mock('../components/RemoteHelp', () => mockStub('help'));
jest.mock('../components/Screensaver', () => mockStub('screensaver'));
jest.mock('../components/SeasonalTheme', () => mockStub('seasonal'));
jest.mock('../components/SeerrNotificationToast', () => mockStub('toast'));
jest.mock('../components/ServerMessagesDialog', () => mockStub('messages'));
jest.mock('../components/SettingsPanel', () => mockStub('settingsPanel'));
jest.mock('../components/ShuffleOverlay', () => mockStub('shuffle'));
jest.mock('../components/Sidebar', () => mockStub('sidebar'));
jest.mock('../components/SpottableInput/SpottableInput', () => mockStub('input'));
jest.mock('../components/SyncPlayDialog', () => mockStub('syncplay'));
jest.mock('../components/TimesUp/TimesUp', () => ({__esModule: true, default: () => <div data-testid="times-up" />}));
jest.mock('../components/TVKeyboard/TVKeyboard', () => mockStub('keyboard'));
jest.mock('../components/UpdateNotification', () => mockStub('update'));
jest.mock('../views/Login', () => mockStub('login'));
jest.mock('../views/Browse', () => ({__esModule: true, default: () => <div data-testid="browse" />}));
jest.mock('../views/LiveTV', () => ({__esModule: true, default: () => <div data-testid="livetv" />}));
jest.mock('../views/Settings', () => mockStub('settings'));
jest.mock('../views/Search', () => mockStub('search'));
jest.mock('../views/Settings/achievements/achievementIcons', () => ({achievementIconPath: () => ''}));
jest.mock('../views/TVHub', () => {
	const {useEffect} = require('react');
	const TVHub = (props) => {
		mockHub.props = props;
		const {active, registerKeyHandler} = props;
		useEffect(() => {
			if (!active) return undefined;
			registerKeyHandler((e) => {
				mockHub.handler(e);
				return true;
			});
			return () => registerKeyHandler(null);
		}, [active, registerKeyHandler]);
		return <div data-testid="hub" />;
	};
	return {__esModule: true, default: TVHub};
});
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

const key = (keyCode, type = 'keydown') => {
	const e = new window.KeyboardEvent(type, {keyCode, bubbles: true, cancelable: true});
	Object.defineProperty(e, 'keyCode', {get: () => keyCode});
	act(() => { window.dispatchEvent(e); });
	return e;
};
const BACK = 10009;
const ENTER = 13;

const flush = async () => {
	await act(async () => {
		for (let i = 0; i < 5; i++) await Promise.resolve();
	});
};

const signIn = (overrides = {}) => Object.assign(mockAuth, {
	isAuthenticated: true, isLoading: false, logout: jest.fn(), serverUrl: 'http://server', serverName: 'S',
	api: {getUserConfiguration: () => Promise.resolve({}), getLibraries: () => Promise.resolve({Items: []})}, user: {Id: 'u1', ServerId: 's1', Policy: {}},
	hasMultipleServers: false, accessToken: 't', connectionState: 'online', revalidateSession: () => {},
	leaveSession: () => {}, serverType: 'jellyfin', hubShell: false, retryHubShell: () => {}
}, overrides);

const setSettings = (settings) => Object.assign(mockSettingsCtx, {
	settings: {exitConfirmation: true, hubNotices: true, ...settings},
	activeTheme: null, syncOnLogin: () => Promise.resolve(), updateSettings: jest.fn(), loaded: true
});

const mount = async () => {
	const view = render(<AppContent />);
	await flush();
	return view;
};

beforeEach(() => {
	mockHub.props = null;
	mockHub.handler = jest.fn();
	mockPlayer.props = null;
	mockHubData.notice = null;
	mockHubData.dismissNotice = jest.fn();
	mockYouTube.props = null;
	mockYouTube.mounts = 0;
	mockTimer.dismiss.mockClear();
	mockGates.pinEnabled = false;
	mockGates.timesUp = false;
	mockExitApp.mockClear();
	mockReleasePlayer.mockClear();
	signIn();
	setSettings({hubEnabled: true});
});

const LINK = {videoId: 'dQw4w9WgXcQ', startSeconds: 7};

const share = async (link = LINK) => {
	let accepted;
	await act(async () => { accepted = mockApp.ref.current.playYouTube(link); });
	await flush();
	return accepted;
};

const back = async () => {
	key(BACK);
	await flush();
};

const intoPlayer = async () => {
	await act(async () => { await mockHub.props.onAction({type: 'resume', item: {Id: 'film', Type: 'Movie'}}); });
	await flush();
	expect(screen.getByTestId('player')).toBeTruthy();
};

test('a link on the hub releases the player and plays, and Back returns to the hub', async () => {
	await mount();
	expect(await share()).toBe(true);
	expect(mockReleasePlayer).toHaveBeenCalledTimes(1);
	expect(screen.getByTestId('youtube').dataset.video).toBe(LINK.videoId);
	expect(mockYouTube.props.startSeconds).toBe(7);
	expect(screen.queryByTestId('hub')).toBeNull();
	expect(mockTimer.enabled).toBe(false);
	expect(mockTimer.dismiss).toHaveBeenCalled();
	key(ENTER);
	expect(mockHub.handler).not.toHaveBeenCalled();
	await back();
	expect(screen.getByTestId('hub')).toBeTruthy();
	expect(screen.queryByTestId('youtube')).toBeNull();
	expect(screen.queryByTestId('exit-dialog')).toBeNull();
});

test('on Home with the hub off the link plays and closing shows Home again', async () => {
	setSettings({hubEnabled: false});
	await mount();
	await share();
	expect(screen.queryByTestId('browse')).toBeNull();
	await act(async () => { mockYouTube.props.onClose(); });
	expect(screen.getByTestId('browse')).toBeTruthy();
	expect(screen.queryByTestId('exit-dialog')).toBeNull();
});

test.each([
	['resolves', (done) => done.resolve()],
	['rejects', (done) => done.reject(new Error('gone'))]
])('a running Player goes only once its release %s, and Back skips it', async (name, settle) => {
	await mount();
	await intoPlayer();
	const done = {};
	mockReleasePlayer.mockImplementationOnce(() => new Promise((resolve, reject) => Object.assign(done, {resolve, reject})));
	await share();
	expect(screen.getByTestId('player')).toBeTruthy();
	expect(screen.queryByTestId('youtube')).toBeNull();
	await act(async () => settle(done));
	await flush();
	expect(screen.queryByTestId('player')).toBeNull();
	expect(screen.getByTestId('youtube')).toBeTruthy();
	await back();
	expect(screen.getByTestId('hub')).toBeTruthy();
});

test('a second link replaces the video and one Back leaves', async () => {
	await mount();
	await share();
	await share({videoId: 'aaaaaaaaaaa', startSeconds: 0});
	expect(screen.getByTestId('youtube').dataset.video).toBe('aaaaaaaaaaa');
	expect(mockYouTube.mounts).toBe(2);
	await back();
	expect(screen.getByTestId('hub')).toBeTruthy();
});

test('a link that arrives during a pending release wins over the older one', async () => {
	await mount();
	await intoPlayer();
	const finish = [];
	const pending = () => new Promise((resolve) => finish.push(resolve));
	mockReleasePlayer.mockImplementationOnce(pending).mockImplementationOnce(pending);
	await share();
	await share({videoId: 'aaaaaaaaaaa', startSeconds: 0});
	await act(async () => finish[1]());
	await act(async () => finish[0]());
	await flush();
	expect(screen.getByTestId('youtube').dataset.video).toBe('aaaaaaaaaaa');
	expect(mockYouTube.mounts).toBe(1);
});

const pendingLink = async () => {
	await mount();
	await intoPlayer();
	let finish;
	mockReleasePlayer.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
	await share();
	return async () => {
		await act(async () => finish());
		await flush();
	};
};

test.each([
	['Home from another client', () => mockApp.ref.current.goHome()],
	['Search from another client', () => mockApp.ref.current.goToSearch({close: () => {}})],
	['Back that leaves the player', () => mockPlayer.props.onBack()],
	['Exit in the player', () => mockPlayer.props.onHome()],
	['Guide in the player', () => mockPlayer.props.onGuide()],
	['Music sent behind', () => mockPlayer.props.onBackground()],
	['Play from another client', () => {
		mockAuth.api.getItem = (Id) => Promise.resolve({Id, Type: 'Movie'});
		return mockApp.ref.current.playItems(['newer'], {startIndex: 0});
	}]
])('%s drops a link that waits for the player', async (name, go) => {
	const finish = await pendingLink();
	await act(async () => { await go(); });
	await flush();
	await finish();
	expect(screen.queryByTestId('youtube')).toBeNull();
	// The released player does not stay behind, so a Play has its own item on screen.
	expect(screen.queryByTestId('player')?.dataset.item).not.toBe('film');
});

test.each([
	['a Back that stays in the player', () => key(BACK)],
	['a Play whose item cannot load', () => {
		mockAuth.api.getItem = () => Promise.reject(new Error('404'));
		return mockApp.ref.current.playItems(['gone'], {startIndex: 0});
	}]
])('%s leaves a waiting link to play', async (name, go) => {
	const finish = await pendingLink();
	await act(async () => { await go(); });
	await flush();
	await finish();
	expect(screen.getByTestId('youtube')).toBeTruthy();
	expect(screen.queryByTestId('player')).toBeNull();
});

test('a Play still loading its item does not replace a newer link', async () => {
	let loaded;
	mockAuth.api.getItem = () => new Promise((resolve) => { loaded = resolve; });
	await mount();
	act(() => { mockApp.ref.current.playItems(['older'], {startIndex: 0}); });
	await share();
	await act(async () => loaded({Id: 'older', Type: 'Movie'}));
	await flush();
	expect(screen.getByTestId('youtube')).toBeTruthy();
	expect(screen.queryByTestId('player')).toBeNull();
});

test('a link closes an open item menu', async () => {
	await mount();
	mockMenu.open = true;
	await share();
	expect(mockMenu.open).toBe(false);
});

test.each([
	['signed out', () => signIn({isAuthenticated: false})],
	['behind the PIN gate', () => { mockGates.pinEnabled = true; }],
	['after time is up', () => { mockGates.timesUp = true; }],
	['in kids mode', () => setSettings({hubEnabled: true, kidsModeEnabled: true})],
	['while the app is hidden', () => { jest.spyOn(document, 'hidden', 'get').mockReturnValue(true); }]
])('refuses a link %s', async (name, arrange) => {
	arrange();
	await mount();
	expect(await share()).toBe(false);
	expect(screen.queryByTestId('youtube')).toBeNull();
	jest.restoreAllMocks();
});

