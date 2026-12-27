import {act, render} from '@testing-library/react';

const mockAv = {state: 'PLAYING', ms: 100000, calls: {}};
// Every function of the module is a mock that answers with `fallback`, unless `own` has one. Each test gets new ones.
const mockModule = (own, fallback) => {
	const made = {};
	return new Proxy(made, {
		get: (target, name) => {
			if (name === '__esModule') return true;
			if (typeof own[name] === 'object') return own[name];
			if (!(name in target)) target[name] = jest.fn(own[name] || fallback);
			return target[name];
		},
		set: (target, name) => delete target[name]
	});
};
const mockVideo = mockModule({
	avplayGetState: () => mockAv.state, avplayGetCurrentTime: () => mockAv.ms, avplayGetDuration: () => 6000000,
	avplayGetTracks: () => [], avplayGetCurrentTracks: () => [], cleanupAVPlay: () => {}, getTizenVersion: () => 4, registerAppStateObserver: () => () => {},
	DTS_FAMILY_CODECS: [], PGS_SUBTITLE_CODECS: [], BURN_IN_SUBTITLE_CODECS: []
}, () => Promise.resolve(true));
const mockPlayback = mockModule({
	PlayMethod: {Transcode: 'Transcode', DirectPlay: 'DirectPlay'}, fetchItemChapters: () => Promise.resolve([]), getHealthMonitor: () => null, getCurrentSession: () => null
}, () => Promise.resolve(null));
const mockForget = () => [mockVideo, mockPlayback].forEach((mocked) => Object.keys(mocked).forEach((name) => {
	mocked[name] = null;
}));
const mockSettings = {seekStep: 10, unpauseRewind: 0};
let mockPopups;

jest.mock('react/jsx-dev-runtime', () => {
	const React = require('react');
	return {jsxDEV: (type, props, key) => React.createElement(type, key === undefined ? props : {...props, key})};
});
jest.mock('@moonfin/platform-tizen/video', () => mockVideo);
jest.mock('../../services/playback', () => mockPlayback);
jest.mock('../../services/jellyfinApi', () => ({
	api: {getSeasons: () => Promise.resolve({Items: []}), getEpisodes: () => Promise.resolve({Items: [{Id: 'e9'}]})},
	createApiForServer: () => ({}), getServerUrl: () => 'http://server', getUserId: () => 'u', getApiKey: () => 'key'
}));
jest.mock('../../services/connectionPool', () => ({getApiForItem: () => null}));
jest.mock('../../services/subtitlePrefs', () => ({saveAudioPref: jest.fn(), saveSubtitlePref: jest.fn()}));
jest.mock('../../services/serverLogger', () => ({__esModule: true, default: {playback: () => {}, playbackError: () => {}}}));
jest.mock('../../services/storage', () => ({getFromStorage: async () => null, saveToStorage: async () => {}}));
jest.mock('../../services/deviceProfile', () => ({getDeviceCapabilities: async () => ({})}));
jest.mock('./initialAudio', () => ({resolveSeriesAudio: async () => null}));
jest.mock('./initialSubtitle', () => ({resolveInitialSubtitle: async () => null}));
jest.mock('../../context/SettingsContext', () => ({useSettings: () => ({settings: mockSettings, updateSetting: () => {}})}));
jest.mock('../../context/SyncPlayContext', () => ({useSyncPlay: () => ({isInGroup: false, lastCommand: null})}));
jest.mock('@enact/spotlight', () => ({__esModule: true, default: {focus: () => false, pause: () => {}, resume: () => {}}}));
jest.mock('@enact/spotlight/Spottable', () => (type) => type);
jest.mock('@enact/spotlight/SpotlightContainerDecorator', () => (config, type) => type);
jest.mock('@enact/sandstone/Button', () => () => null);
jest.mock('@enact/i18n/$L', () => ({__esModule: true, default: (text) => text}));
jest.mock('./PlayerControls', () => ({controlsVisible}) => (controlsVisible ? <div data-old-controls /> : null));
jest.mock('./useSegmentPopups', () => ({
	__esModule: true,
	isSkipPromptFocused: () => false,
	default: (args) => {
		mockPopups = args;
		return {handlePopupKeyDown: () => false, resetPopups: () => {}, checkSegments: () => {}, cancelNextEpisodeCountdown: () => {},
			suppressSeekPrompts: () => {}, noteViewerActivity: () => {}, noteSeek: () => {}};
	}
}));
jest.mock('../../components/TrickplayPreview', () => ({__esModule: true, default: () => null, hasTrickplayPreview: () => true}));
jest.mock('../../components/LoadingAnimation', () => () => null);

const Player = require('./TizenPlayer').default;

const audioStreams = [{index: 1, codec: 'aac'}, {index: 2, codec: 'aac'}];
const info = {url: 'http://server/v', playMethod: 'Transcode', audioStreams, selectedAudioStreamIndex: 1, subtitleStreams: [], runTimeTicks: 60000000000, mediaSource: {}};
const movie = {Id: 'm1', Type: 'Movie', Name: 'Heat'};
const other = {Id: 'm2', Type: 'Movie', Name: 'Ronin'};
let player, overPlayer;

const settle = (ms = 0) => act(async () => {
	await jest.advanceTimersByTimeAsync(ms);
});
const open = async (props) => {
	const view = render(<Player item={movie} onBack={() => {}} onPlayNext={jest.fn()} overPlayer={overPlayer} {...props} />);
	await settle(4000);
	return view;
};
const press = async (keyCode) => {
	await act(async () => {
		window.dispatchEvent(new window.KeyboardEvent('keydown', {keyCode, bubbles: true}));
		window.dispatchEvent(new window.KeyboardEvent('keyup', {keyCode, bubbles: true}));
	});
};
const oldControls = () => document.querySelector('[data-old-controls]');
const MEDIA_FORWARD = 417;
const CHANNEL_UP = 427;

beforeEach(() => {
	jest.useFakeTimers();
	jest.spyOn(console, 'log').mockImplementation(() => {});
	mockForget();
	mockPlayback.getPlaybackInfo.mockResolvedValue(info);
	overPlayer = {
		attach: jest.fn((attached) => {
			player = attached;
		}),
		changed: jest.fn(), bar: jest.fn(), moved: jest.fn()
	};
});
afterEach(() => jest.useRealTimers());

test('media keys, CH, unknown keys and a skipped prompt show the new bar, only More shows the old controls', async () => {
	await open();
	for (const key of [MEDIA_FORWARD, CHANNEL_UP, 999]) await press(key);
	act(() => mockPopups.showControls());
	expect(overPlayer.bar).toHaveBeenCalledTimes(4);
	expect(oldControls()).toBeNull();
	act(() => player.controls());
	expect(oldControls()).not.toBeNull();
});

test('the functions of the fast page move by the set step without a pause and switch tracks', async () => {
	await open();
	for (let i = 0; i < 4; i++) {
		await act(async () => {
			player.skip(1);
		});
		await act(async () => {
			window.dispatchEvent(new window.KeyboardEvent('keyup', {keyCode: 39}));
		});
		mockAv.ms = 100000;
		await settle(600);
	}
	expect(mockVideo.avplaySeek.mock.calls.slice(-4)).toEqual([[110000], [110000], [110000], [110000]]);
	expect(mockVideo.avplayPause).not.toHaveBeenCalled();
	expect(overPlayer.moved).toHaveBeenCalled();
	await act(async () => {
		player.audio(2);
		player.audio(7);
		player.subtitle(-1);
	});
	expect(mockPlayback.changeAudioStream.mock.calls.map(([index]) => index)).toEqual([2]);
	expect(player.state().subtitleIndex).toBe(-1);
	expect(oldControls()).toBeNull();
});

test('a loading item has no tracks of the one before and is never its own next episode', async () => {
	const view = await open({videoQueue: [movie, other]});
	expect(player.state().audio).toEqual(audioStreams);
	expect(player.state().next.Id).toBe('m2');
	mockPlayback.getPlaybackInfo.mockReturnValue(new Promise(() => {}));
	view.rerender(<Player item={other} videoQueue={[movie, other]} onBack={() => {}} overPlayer={overPlayer} />);
	await settle();
	expect(player.state()).toMatchObject({loading: true, audio: [], subtitles: [], next: null});
});

test('a track answer after the viewer changed the item opens no stream', async () => {
	let answer;
	mockPlayback.changeAudioStream.mockReturnValue(new Promise((resolve) => {
		answer = resolve;
	}));
	const view = await open();
	await act(async () => {
		player.audio(2);
	});
	const isCurrent = mockPlayback.changeAudioStream.mock.calls[0][2];
	view.rerender(<Player item={other} onBack={() => {}} overPlayer={overPlayer} />);
	await settle(4000);
	const opened = mockVideo.avplayOpen.mock.calls.length;
	await act(async () => {
		answer({...info, url: 'http://server/old'});
	});
	expect(isCurrent()).toBe(false);
	expect(mockVideo.avplayOpen.mock.calls).toHaveLength(opened);
});

test('without the fast page a media key shows the old controls', async () => {
	await open({overPlayer: undefined});
	await press(MEDIA_FORWARD);
	expect(oldControls()).not.toBeNull();
});
