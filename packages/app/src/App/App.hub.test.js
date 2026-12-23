// Real AppContent with its providers and child views mocked at their boundary: the root, Back,
// who owns a key, the gates and the kickoff notice of the TV hub (phase B 5.2, 7.1, 8.2, 13.1).
import {act, render, screen} from '@testing-library/react';

const mockAuth = {};
const mockSettingsCtx = {};
const mockHubData = {rows: [], notice: null, dismissNotice: jest.fn()};
const mockHub = {props: null, handler: null};
const mockPlayer = {props: null};
const mockGates = {pinEnabled: false, timesUp: false};
const mockExitApp = jest.fn();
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

// After the mocks: the keyboard bus is real, so the test can open "the keyboard".
const {AppContent} = require('./App');
const {publishTvKeyboardVisibility} = require('../components/TVKeyboard/keyboardBus');

const key = (keyCode, type = 'keydown') => {
	const e = new window.KeyboardEvent(type, {keyCode, bubbles: true, cancelable: true});
	Object.defineProperty(e, 'keyCode', {get: () => keyCode});
	act(() => { window.dispatchEvent(e); });
	return e;
};
const BACK = 10009;
const ENTER = 13;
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

const setSettings = (settings) => Object.assign(mockSettingsCtx, {
	settings: {exitConfirmation: true, hubNotices: true, ...settings},
	activeTheme: null, syncOnLogin: () => Promise.resolve(), updateSettings: jest.fn(), loaded: true
});

const NOTICE = {id: 'kickoff:p1', title: 'Final', item: {Id: 'ch9', Type: 'TvChannel'}, lineup: [{Id: 'ch9'}]};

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
	signIn();
	setSettings({hubEnabled: true});
});

describe('root and Back', () => {
	test('with the hub on, the app opens on the hub and Back there neither exits nor asks to', async () => {
		await mount();
		expect(screen.getByTestId('hub')).toBeTruthy();
		key(BACK);
		expect(mockHub.handler).toHaveBeenCalledTimes(1);
		expect(screen.queryByTestId('exit-dialog')).toBeNull();
		expect(mockExitApp).not.toHaveBeenCalled();
	});

	test('the disabled path keeps Home as the root and Back on Home asks to exit', async () => {
		setSettings({hubEnabled: false});
		await mount();
		expect(screen.queryByTestId('hub')).toBeNull();
		expect(screen.getByTestId('browse')).toBeTruthy();
		key(BACK);
		expect(screen.getByTestId('exit-dialog')).toBeTruthy();
	});

	test('an action into Home and Back returns to the hub, not to an exit', async () => {
		await mount();
		await act(async () => { await mockHub.props.onAction({type: 'browse'}); });
		expect(mockHub.props).toBeTruthy();
		expect(screen.queryByTestId('hub')).toBeNull();
		key(BACK);
		await flush();
		expect(screen.getByTestId('hub')).toBeTruthy();
		expect(screen.queryByTestId('exit-dialog')).toBeNull();
	});

	test('Settings asks for the exit through the app, with the dialog when confirmation is on', async () => {
		await mount();
		act(() => { window.dispatchEvent(new CustomEvent('moonfin:exitApp')); });
		expect(screen.getByTestId('exit-dialog')).toBeTruthy();
		expect(mockExitApp).not.toHaveBeenCalled();
	});

	test('Settings exits at once when confirmation is off', async () => {
		setSettings({hubEnabled: true, exitConfirmation: false});
		await mount();
		act(() => { window.dispatchEvent(new CustomEvent('moonfin:exitApp')); });
		expect(mockExitApp).toHaveBeenCalledTimes(1);
	});
});

describe('key ownership', () => {
	test('the hub sees a keyup only for a keydown it took', async () => {
		await mount();
		key(ENTER, 'keyup');
		expect(mockHub.handler).not.toHaveBeenCalled();
		key(ENTER);
		key(ENTER, 'keyup');
		expect(mockHub.handler.mock.calls.map(([e]) => e.type)).toEqual(['keydown', 'keyup']);
	});

	test('an open keyboard owns the keys, the hub sees none', async () => {
		await mount();
		act(() => publishTvKeyboardVisibility(true, document.body));
		try {
			key(ENTER);
			key(BACK);
			expect(mockHub.handler).not.toHaveBeenCalled();
		} finally {
			act(() => publishTvKeyboardVisibility(false));
		}
	});

	test('the exit dialog owns the keys over the hub', async () => {
		await mount();
		act(() => { window.dispatchEvent(new CustomEvent('moonfin:exitApp')); });
		key(ENTER);
		expect(mockHub.handler).not.toHaveBeenCalled();
	});

	test('a PIN gate keeps the hub from rendering keys and the notice from showing', async () => {
		mockGates.pinEnabled = true;
		mockHubData.notice = NOTICE;
		await mount();
		key(ENTER);
		expect(mockHub.handler).not.toHaveBeenCalled();
		expect(screen.queryByRole('status')).toBeNull();
	});
});

describe('kickoff notice', () => {
	test('one notice over the hub menu, display only: Back goes to the hub', async () => {
		mockHubData.notice = NOTICE;
		await mount();
		act(() => mockHub.props.onModeChange?.('menu'));
		expect(screen.getAllByRole('status')).toHaveLength(1);
		expect(screen.getByText('In Live TV')).toBeTruthy();
		key(BACK);
		expect(mockHubData.dismissNotice).not.toHaveBeenCalled();
		expect(mockHub.handler).toHaveBeenCalledTimes(1);
	});

	test('over the gallery it offers OK, and Back dismisses it once, the hub never sees that Back', async () => {
		mockHubData.notice = NOTICE;
		await mount();
		act(() => mockHub.props.onModeChange('gallery'));
		expect(screen.getByText('OK to switch')).toBeTruthy();
		key(BACK);
		key(BACK, 'keyup');
		expect(mockHubData.dismissNotice).toHaveBeenCalledTimes(1);
		expect(mockHub.handler).not.toHaveBeenCalled();
	});

	test('notices off, kids mode or the hub off: no notice anywhere', async () => {
		mockHubData.notice = NOTICE;
		for (const settings of [{hubEnabled: true, hubNotices: false}, {hubEnabled: true, kidsModeEnabled: true}, {hubEnabled: false}]) {
			setSettings(settings);
			const view = await mount();
			expect(screen.queryByRole('status')).toBeNull();
			view.unmount();
		}
	});

	test('a gallery kickoff tunes through the guarded path, and Back afterwards goes to the hub', async () => {
		mockHubData.notice = NOTICE;
		await mount();
		await act(async () => { await mockHub.props.onAction({type: 'kickoff', item: NOTICE.item, lineup: NOTICE.lineup}); });
		await flush();
		expect(mockHubData.dismissNotice).toHaveBeenCalled();
		expect(screen.getByTestId('player').dataset.item).toBe('ch9');
		act(() => mockPlayer.props.onBack());
		await flush();
		expect(screen.getByTestId('hub')).toBeTruthy();
	});

	test('kids mode refuses a kickoff tune', async () => {
		setSettings({hubEnabled: true, kidsModeEnabled: true});
		await mount();
		await act(async () => { await mockHub.props.onAction({type: 'kickoff', item: NOTICE.item}); });
		await flush();
		expect(screen.queryByTestId('player')).toBeNull();
	});
});

describe('kickoff in the player', () => {
	const intoPlayer = async () => {
		const view = await mount();
		await act(async () => { await mockHub.props.onAction({type: 'resume', item: {Id: 'film', Type: 'Movie'}}); });
		await flush();
		expect(screen.getByTestId('player').dataset.item).toBe('film');
		return view;
	};

	test('the app arms the player, and the words follow what the player reports', async () => {
		mockHubData.notice = NOTICE;
		await intoPlayer();
		expect(mockPlayer.props.kickoff).toBe(true);
		expect(screen.getByText('In Live TV')).toBeTruthy();
		act(() => mockPlayer.props.onKickoffSwitchChange(true));
		expect(screen.getByText('OK to switch')).toBeTruthy();
		// The player owns OK and Back here: the app neither navigates nor dismisses on them.
		key(BACK);
		key(ENTER);
		await flush();
		expect(screen.getByTestId('player').dataset.item).toBe('film');
		expect(mockHubData.dismissNotice).not.toHaveBeenCalled();
	});

	test('an app dialog disarms the player', async () => {
		mockHubData.notice = NOTICE;
		await intoPlayer();
		act(() => { window.dispatchEvent(new CustomEvent('moonfin:exitApp')); });
		expect(mockPlayer.props.kickoff).toBe(false);
		act(() => mockPlayer.props.onKickoffSwitchChange(true));
		expect(screen.getByText('In Live TV')).toBeTruthy();
	});

	test('OK runs the player teardown once, then tunes the channel', async () => {
		mockHubData.notice = NOTICE;
		await intoPlayer();
		const release = jest.fn(() => Promise.resolve());
		await act(async () => { await mockPlayer.props.onKickoff({release}); });
		await flush();
		expect(release).toHaveBeenCalledTimes(1);
		expect(mockReleasePlayer).not.toHaveBeenCalled();
		expect(screen.getByTestId('player').dataset.item).toBe('ch9');
	});

	const surfTo = async (id) => {
		await act(async () => { mockPlayer.props.onPlayNext({Id: id, Type: 'TvChannel'}); });
		await flush();
		expect(screen.getByTestId('player').dataset.item).toBe(id);
	};

	test('OK for the channel the player already plays only dismisses the notice', async () => {
		mockHubData.notice = NOTICE;
		await intoPlayer();
		await surfTo('ch9');
		const release = jest.fn(() => Promise.resolve());
		await act(async () => { await mockPlayer.props.onKickoff({release, playingId: 'ch9'}); });
		await flush();
		expect(release).not.toHaveBeenCalled();
		expect(mockReleasePlayer).not.toHaveBeenCalled();
		expect(mockHubData.dismissNotice).toHaveBeenCalled();
		expect(screen.getByTestId('player').dataset.item).toBe('ch9');
	});

	test('OK for another channel than the one playing releases it and tunes the target', async () => {
		mockHubData.notice = NOTICE;
		await intoPlayer();
		await surfTo('ch5');
		const release = jest.fn(() => Promise.resolve());
		await act(async () => { await mockPlayer.props.onKickoff({release, playingId: 'ch5'}); });
		await flush();
		expect(release).toHaveBeenCalledTimes(1);
		expect(screen.getByTestId('player').dataset.item).toBe('ch9');
	});

	test('after surfing away from a kicked-off channel, OK tunes it again', async () => {
		mockHubData.notice = NOTICE;
		await intoPlayer();
		const release = jest.fn(() => Promise.resolve());
		await act(async () => { await mockPlayer.props.onKickoff({release, playingId: 'film'}); });
		await flush();
		expect(screen.getByTestId('player').dataset.item).toBe('ch9');
		await surfTo('ch5');
		await act(async () => { await mockPlayer.props.onKickoff({release, playingId: 'ch5'}); });
		await flush();
		expect(release).toHaveBeenCalledTimes(2);
		expect(screen.getByTestId('player').dataset.item).toBe('ch9');
	});

	test('a second OK during the teardown does nothing', async () => {
		mockHubData.notice = NOTICE;
		await intoPlayer();
		let finish;
		const release = jest.fn(() => new Promise((resolve) => { finish = resolve; }));
		let first;
		act(() => { first = mockPlayer.props.onKickoff({release}); });
		act(() => { mockPlayer.props.onKickoff({release}); });
		await act(async () => { finish(); await first; });
		expect(release).toHaveBeenCalledTimes(1);
	});

	test('Exit during the teardown cancels the tune', async () => {
		mockHubData.notice = NOTICE;
		await intoPlayer();
		let finish;
		const release = () => new Promise((resolve) => { finish = resolve; });
		let pending;
		act(() => { pending = mockPlayer.props.onKickoff({release}); });
		act(() => mockPlayer.props.onHome());
		await act(async () => { finish(); await pending; });
		await flush();
		expect(screen.queryByTestId('player')).toBeNull();
		expect(screen.getByTestId('hub')).toBeTruthy();
	});

	const startSlowKickoff = () => {
		const pending = {};
		const release = jest.fn(() => new Promise((resolve) => { pending.finish = resolve; }));
		act(() => { pending.done = mockPlayer.props.onKickoff({release}); });
		expect(release).toHaveBeenCalledTimes(1);
		return pending;
	};

	test('an account switch during the teardown cancels the tune', async () => {
		mockHubData.notice = NOTICE;
		const view = await intoPlayer();
		const pending = startSlowKickoff();
		signIn({user: {Id: 'u2', ServerId: 's1', Policy: {}}});
		view.rerender(<AppContent />);
		await act(async () => { pending.finish(); await pending.done; });
		await flush();
		expect(screen.queryByTestId('player')).toBeNull();
	});

	test('kids mode turned on during the teardown refuses the tune and leaves no black player', async () => {
		mockHubData.notice = NOTICE;
		const view = await intoPlayer();
		const pending = startSlowKickoff();
		setSettings({hubEnabled: true, kidsModeEnabled: true});
		view.rerender(<AppContent />);
		await act(async () => { pending.finish(); await pending.done; });
		await flush();
		expect(screen.queryByTestId('player')).toBeNull();
		expect(screen.getByTestId('hub')).toBeTruthy();
	});
});

test('Exit in a panel goes to the hub', async () => {
	await mount();
	await act(async () => { await mockHub.props.onAction({type: 'browse'}); });
	key(EXIT);
	await flush();
	expect(screen.getByTestId('hub')).toBeTruthy();
});
