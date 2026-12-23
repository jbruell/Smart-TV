// The hub's wiring in the real AppContent, with the same boundary mocks as App.hub.test.js: the
// reset token (phase B 7.4, 9.2), the shell's way to sign-in (8.1) and the YouTube launch (9.3).
import {act, render, screen} from '@testing-library/react';

const mockAuth = {};
const mockSettingsCtx = {};
const mockHubData = {rows: [], notice: null, dismissNotice: jest.fn()};
const mockHub = {props: null, handler: null};
const mockPlayer = {props: null};
const mockGates = {pinEnabled: false, timesUp: false};
const mockExitApp = jest.fn();
const mockReleasePlayer = jest.fn(() => Promise.resolve());
const mockPlatform = {tizen: false};
const mockSystem = {launch: jest.fn(), relaunch: null};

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
	return ({spotlightId, spotlightDisabled, ...rest}) => React.createElement(type, rest); // eslint-disable-line no-unused-vars
});
jest.mock('@enact/spotlight/SpotlightContainerDecorator', () => (config, type) => type);

jest.mock('../context/AuthContext', () => ({AuthProvider: ({children}) => children, useAuth: () => mockAuth}));
jest.mock('../context/SettingsContext', () => ({SettingsProvider: ({children}) => children, useSettings: () => mockSettingsCtx}));
jest.mock('../context/SeerrContext', () => ({SeerrProvider: ({children}) => children, useSeerr: () => ({})}));
jest.mock('../context/AchievementsContext', () => ({AchievementsProvider: ({children}) => children, useAchievements: () => ({unlocks: null, clearUnlocks: () => {}, incomingMessages: []})}));
jest.mock('../context/ServerMessagesContext', () => ({ServerMessagesProvider: ({children}) => children, useServerMessages: () => ({pendingPopups: []})}));
jest.mock('../context/SyncPlayContext', () => ({SyncPlayProvider: ({children}) => children, useSyncPlay: () => ({isDialogOpen: false, isInGroup: false})}));

jest.mock('../hooks/useVersionCheck', () => ({useVersionCheck: () => ({updateInfo: null})}));
jest.mock('../hooks/useInactivityTimer', () => () => ({isInactive: false, dismiss: () => {}, wake: () => {}}));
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
	releasePlayer: () => mockReleasePlayer(), runPlayerCommand: () => {}, setAppControls: () => {}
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
jest.mock('@moonfin/platform-tizen/hubSystem', () => ({
	launchYouTube: (isCancelled) => mockSystem.launch(isCancelled),
	onRelaunch: (handler) => {
		mockSystem.relaunch = handler;
		return () => {};
	}
}));
jest.mock('@moonfin/platform-tizen/smarthub', () => ({initSmartHub: () => {}}));
jest.mock('../platform', () => ({isTizen: () => mockPlatform.tizen, isWebOS: () => false, getPlatform: () => 'tizen'}));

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

const {AppContent} = require('./App');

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
	leaveSession: () => {}, serverType: 'jellyfin', hubShell: false, retryHubShell: () => {}
}, overrides);

const useSettingsWith = (settings) => Object.assign(mockSettingsCtx, {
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
	mockGates.pinEnabled = false;
	mockGates.timesUp = false;
	mockExitApp.mockClear();
	mockReleasePlayer.mockClear();
	mockPlatform.tizen = false;
	mockSystem.launch = jest.fn();
	mockSystem.relaunch = null;
	signIn();
	useSettingsWith({hubEnabled: true});
});

// A launch the test settles by hand, with the predicate the app handed over.
const controlledLaunch = () => {
	const calls = [];
	mockSystem.launch = jest.fn((isCancelled) => new Promise((resolve) => calls.push({isCancelled, resolve})));
	return calls;
};

const setHidden = (hidden) => {
	Object.defineProperty(document, 'hidden', {configurable: true, get: () => hidden});
	act(() => { document.dispatchEvent(new Event('visibilitychange')); });
};

afterEach(() => {
	delete document.hidden;
	jest.restoreAllMocks();
});

describe('reset token', () => {
	test('starts at 0, a plain Back keeps it and Exit gives a new one', async () => {
		await mount();
		expect(mockHub.props.resetToken).toBe(0);
		await act(async () => { await mockHub.props.onAction({type: 'browse'}); });
		key(BACK);
		await flush();
		expect(screen.getByTestId('hub')).toBeTruthy();
		expect(mockHub.props.resetToken).toBe(0);
		await act(async () => { await mockHub.props.onAction({type: 'browse'}); });
		key(EXIT);
		await flush();
		expect(screen.getByTestId('hub')).toBeTruthy();
		expect(mockHub.props.resetToken).toBe(1);
	});

	test('a relaunch while the hub already shows gives a new token', async () => {
		mockPlatform.tizen = true;
		await mount();
		expect(mockSystem.relaunch).toEqual(expect.any(Function));
		jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 60000);
		act(() => mockSystem.relaunch());
		await flush();
		expect(screen.getByTestId('hub')).toBeTruthy();
		expect(mockHub.props.resetToken).toBe(1);
	});

	test('a return to the page on the hub gives a new token, one on another panel does not', async () => {
		await mount();
		setHidden(true);
		setHidden(false);
		await flush();
		expect(mockHub.props.resetToken).toBe(1);
		await act(async () => { await mockHub.props.onAction({type: 'browse'}); });
		setHidden(true);
		setHidden(false);
		key(BACK);
		await flush();
		expect(mockHub.props.resetToken).toBe(1);
	});
});

describe('shell sign-in', () => {
	const shell = () => signIn({isAuthenticated: false, user: null, hubShell: true, leaveHubShell: jest.fn()});

	test('signIn in the shell leaves it through the auth context', async () => {
		shell();
		await mount();
		expect(screen.getByTestId('hub')).toBeTruthy();
		await act(async () => { await mockHub.props.onAction({type: 'signIn'}); });
		expect(mockAuth.leaveHubShell).toHaveBeenCalledTimes(1);
	});

	test('with the shell ended, the hub gives way to sign-in', async () => {
		shell();
		const view = await mount();
		Object.assign(mockAuth, {hubShell: false});
		view.rerender(<AppContent />);
		await flush();
		expect(screen.queryByTestId('hub')).toBeNull();
		expect(screen.getByTestId('login')).toBeTruthy();
	});

	test('signIn outside the shell does nothing', async () => {
		signIn({leaveHubShell: jest.fn()});
		await mount();
		await act(async () => { await mockHub.props.onAction({type: 'signIn'}); });
		expect(mockAuth.leaveHubShell).not.toHaveBeenCalled();
	});
});

describe('YouTube launch', () => {
	beforeEach(() => { mockPlatform.tizen = true; });

	const start = async () => {
		let done;
		act(() => { done = mockHub.props.onAction({type: 'youtube'}); });
		await flush();
		return {done};
	};

	test('a success clears the leaving state with no error', async () => {
		const calls = controlledLaunch();
		await mount();
		const {done} = await start();
		expect(mockHub.props.leaving).toBe(true);
		expect(calls[0].isCancelled()).toBe(false);
		await act(async () => { calls[0].resolve(true); await done; });
		expect(mockHub.props.leaving).toBe(false);
		expect(mockHub.props.error).toBeNull();
	});

	test('a failure shows the error', async () => {
		const calls = controlledLaunch();
		await mount();
		const {done} = await start();
		await act(async () => { calls[0].resolve(false); await done; });
		expect(mockHub.props.error).toBe('YouTube did not start');
	});

	test('Back cancels it at once and its late answer shows no error', async () => {
		const calls = controlledLaunch();
		await mount();
		const {done} = await start();
		await act(async () => { await mockHub.props.onAction({type: 'cancel'}); });
		expect(calls[0].isCancelled()).toBe(true);
		expect(mockHub.props.leaving).toBe(false);
		await act(async () => { calls[0].resolve(false); await done; });
		expect(mockHub.props.error).toBeNull();
	});

	test('a newer attempt supersedes the older, whose answer changes nothing', async () => {
		const calls = controlledLaunch();
		await mount();
		const {done: first} = await start();
		const {done: second} = await start();
		expect(calls[0].isCancelled()).toBe(true);
		expect(calls[1].isCancelled()).toBe(false);
		await act(async () => { calls[0].resolve(false); await first; });
		expect(mockHub.props.leaving).toBe(true);
		expect(mockHub.props.error).toBeNull();
		await act(async () => { calls[1].resolve(true); await second; });
		expect(mockHub.props.leaving).toBe(false);
	});

	test('a gate or a sign-out cancels it', async () => {
		const calls = controlledLaunch();
		const view = await mount();
		await start();
		mockGates.timesUp = true;
		view.rerender(<AppContent />);
		expect(calls[0].isCancelled()).toBe(true);
		mockGates.timesUp = false;
		view.rerender(<AppContent />);
		await flush();

		await start();
		signIn({isAuthenticated: false, user: null});
		view.rerender(<AppContent />);
		expect(calls[1].isCancelled()).toBe(true);
	});

	test('leaving the hub cancels it', async () => {
		const calls = controlledLaunch();
		await mount();
		await start();
		await act(async () => { await mockHub.props.onAction({type: 'browse'}); });
		expect(screen.queryByTestId('hub')).toBeNull();
		expect(calls[0].isCancelled()).toBe(true);
	});

	test('unmount cancels it', async () => {
		const calls = controlledLaunch();
		const view = await mount();
		await start();
		view.unmount();
		expect(calls[0].isCancelled()).toBe(true);
	});

	test('a page that hid meanwhile shows no error for a late failure', async () => {
		const calls = controlledLaunch();
		await mount();
		const {done} = await start();
		setHidden(true);
		expect(calls[0].isCancelled()).toBe(false);
		await act(async () => { calls[0].resolve(false); await done; });
		setHidden(false);
		await flush();
		expect(mockHub.props.error).toBeNull();
	});
});
