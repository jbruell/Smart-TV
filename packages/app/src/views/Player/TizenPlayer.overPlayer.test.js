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
	PlayMethod: {Transcode: 'Transcode', DirectPlay: 'DirectPlay'}, fetchItemChapters: () => Promise.resolve([]), getHealthMonitor: () => null, getCurrentSession: () => null, onEndedOnServer: () => () => {}, isEndedOnServer: () => false, siloStreamTokenRenewed: () => false
}, () => Promise.resolve(null));
const mockForget = () => [mockVideo, mockPlayback].forEach((mocked) => Object.keys(mocked).forEach((name) => {
	mocked[name] = null;
}));
const mockSettings = {seekStep: 10, unpauseRewind: 0};
let mockPopups, mockPromptShown, mockStartSubtitle;
const mockGetEpisodes = jest.fn();

jest.mock('react/jsx-dev-runtime', () => {
	const React = require('react');
	return {jsxDEV: (type, props, key) => React.createElement(type, key === undefined ? props : {...props, key})};
});
jest.mock('@moonfin/platform-tizen/video', () => mockVideo);
jest.mock('../../services/playback', () => mockPlayback);
jest.mock('../../services/jellyfinApi', () => ({
	api: {getLiveTvChannels: () => Promise.resolve({Items: []}), getSeasons: () => Promise.resolve({Items: [{Id: 's1'}]}), getEpisodes: (...args) => mockGetEpisodes(...args)},
	createApiForServer: () => ({}), getServerUrl: () => 'http://server', getUserId: () => 'u', getApiKey: () => 'key'
}));
jest.mock('../../services/connectionPool', () => ({getApiForItem: () => null}));
jest.mock('../../services/subtitlePrefs', () => ({saveAudioPref: jest.fn(), saveSubtitlePref: jest.fn()}));
jest.mock('../../services/serverLogger', () => ({__esModule: true, default: {playback: () => {}, playbackError: () => {}, warn: () => {}, LOG_CATEGORIES: {}}}));
jest.mock('../../services/storage', () => ({getFromStorage: async () => null, saveToStorage: async () => {}}));
jest.mock('../../services/deviceProfile', () => ({getDeviceCapabilities: async () => ({})}));
jest.mock('./initialAudio', () => ({resolveSeriesAudio: async () => null, directPlayAudio: async (pick) => pick}));
jest.mock('./initialSubtitle', () => ({resolveInitialSubtitle: async () => mockStartSubtitle}));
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
		return {skipPromptShown: mockPromptShown, skipSegment: mockPromptShown ? {type: 'intro', start: 0, remainingSeconds: 9, progress: 1} : null, handlePopupKeyDown: () => false, resetPopups: () => {}, checkSegments: () => {}, cancelNextEpisodeCountdown: () => {},
			suppressSeekPrompts: () => {}, noteViewerActivity: () => {}, noteSeek: () => {}, handlePlayNextNow: () => args.onPlayNext(args.nextEpisode)};
	}
}));
jest.mock('../../components/TrickplayPreview', () => ({__esModule: true, default: () => null, hasTrickplayPreview: () => true}));
jest.mock('../../components/LoadingAnimation', () => () => null);
jest.mock('./SkipSegmentOverlay', () => () => null);

const Player = require('./TizenPlayer').default;

const audioStreams = [{index: 1, codec: 'aac'}, {index: 2, codec: 'aac'}];
const info = {url: 'http://server/v', playMethod: 'Transcode', audioStreams, selectedAudioStreamIndex: 1, subtitleStreams: [], runTimeTicks: 60000000000, mediaSource: {}};
const movie = {Id: 'm1', Type: 'Movie', Name: 'Heat'};
const other = {Id: 'm2', Type: 'Movie', Name: 'Ronin'};
let player, overPlayer, mockRerender;

const settle = (ms = 0) => act(async () => {
	await jest.advanceTimersByTimeAsync(ms);
});
const open = async (props) => {
	const view = render(<Player item={movie} onBack={() => {}} onPlayNext={jest.fn()} overPlayer={overPlayer} {...props} />);
	await settle(4000);
	mockRerender = (item) => view.rerender(<Player item={item} onBack={() => {}} overPlayer={overPlayer} />);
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
	mockPromptShown = false;
	mockStartSubtitle = null;
	mockGetEpisodes.mockReset().mockResolvedValue({Items: [{Id: 'e9'}]});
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

const episode = {Id: 'e1', Type: 'Episode', Name: 'One', SeriesId: 's', SeasonId: 's1'};
const listener = () => mockVideo.avplaySetListener.mock.calls.slice(-1)[0][0];
const channel = {Id: 'c1', Type: 'TvChannel', Name: 'One'};
const keyUp = () => act(async () => {
	window.dispatchEvent(new window.KeyboardEvent('keyup', {keyCode: 39}));
});

test('next, episodes and episode of the fast page use the queue, the season list and the player hand over', async () => {
	const onPlayNext = jest.fn();
	const queued = {...episode, Id: 'e2'};
	await open({item: episode, videoQueue: [episode, queued], onPlayNext});
	await act(async () => player.episodes());
	await settle(100);
	expect(mockGetEpisodes).toHaveBeenCalledWith('s', 's1');
	expect(player.state().episodes.map(({Id}) => Id)).toEqual(['e9']);
	await act(async () => player.next());
	await settle(100);
	expect(onPlayNext.mock.calls[0][0]).toBe(queued);
	await act(async () => player.episode(episode));
	expect(onPlayNext).toHaveBeenCalledTimes(1);
	await act(async () => player.episode({Id: 'e9'}));
	await settle(100);
	expect(onPlayNext).toHaveBeenLastCalledWith({Id: 'e9'}, {resume: true});
});

test('a second skip during a landing seek goes on from its target', async () => {
	await open();
	mockVideo.avplaySeek.mockReturnValue(new Promise(() => {}));
	for (let i = 0; i < 2; i++) {
		await act(async () => player.skip(1));
		await keyUp();
		await settle(600);
	}
	expect(mockVideo.avplaySeek.mock.calls.slice(-2)).toEqual([[110000], [120000]]);
});

test('a pending skip does not freeze the time of the next item', async () => {
	const view = await open();
	await act(async () => player.skip(1));
	view.rerender(<Player item={other} onBack={() => {}} overPlayer={overPlayer} />);
	mockAv.ms = 5000;
	await settle(6000);
	expect(overPlayer.moved.mock.calls.slice(-1)[0][0]).toBe(5);
	mockAv.ms = 100000;
});

test('a live recovery keeps the chosen audio and the burned in subtitle', async () => {
	mockPlayback.getPlaybackInfo.mockResolvedValue({...info, subtitleStreams: [{index: 4, isBurnIn: true}]});
	mockPlayback.changeAudioStream.mockResolvedValue({...info, url: 'http://server/audio2'});
	mockPlayback.changeSubtitleStream.mockResolvedValue({...info, url: 'http://server/burned'});
	await open({item: channel});
	await act(async () => player.subtitle(4));
	await settle(5000);
	await act(async () => player.audio(2));
	await settle(5000);
	act(() => listener().oncurrentplaytime(1000));
	const before = mockPlayback.getPlaybackInfo.mock.calls.length;
	act(() => listener().onbufferingstart());
	await settle(9000);
	expect(mockPlayback.getPlaybackInfo.mock.calls[before][1]).toMatchObject({audioStreamIndex: 2, subtitleStreamIndex: 4});
});

test('a switched live track gets 30 s for its first frame, and is still recovered after that', async () => {
	mockPlayback.changeAudioStream.mockResolvedValue({...info, url: 'http://server/audio2'});
	await open({item: channel});
	act(() => listener().oncurrentplaytime(1000));
	await act(async () => player.audio(2));
	act(() => listener().onbufferingstart());
	const before = mockPlayback.getPlaybackInfo.mock.calls.length;
	await settle(29000);
	expect(mockPlayback.getPlaybackInfo).toHaveBeenCalledTimes(before);
	await settle(2000);
	expect(mockPlayback.getPlaybackInfo).toHaveBeenCalledTimes(before + 1);
});

test('a refused audio switch leaves the track before checked', async () => {
	jest.spyOn(console, 'error').mockImplementation(() => {});
	await open();
	mockPlayback.changeAudioStream.mockRejectedValue(new Error('offline'));
	await act(async () => player.audio(2));
	await settle(100);
	expect(player.state().audioIndex).toBe(1);
});

test('a refused subtitle switch leaves the burned in track checked, and it can be chosen away again', async () => {
	jest.spyOn(console, 'error').mockImplementation(() => {});
	mockPlayback.getPlaybackInfo.mockResolvedValue({...info, subtitleStreams: [{index: 4, isBurnIn: true}]});
	mockPlayback.changeSubtitleStream.mockResolvedValue({...info, url: 'http://server/burned'});
	await open();
	await act(async () => player.subtitle(4));
	await settle(5000);
	mockPlayback.changeSubtitleStream.mockRejectedValue(new Error('offline'));
	for (let i = 0; i < 2; i++) {
		await act(async () => player.subtitle(-1));
		await settle(100);
		expect(player.state().subtitleIndex).toBe(4);
	}
	expect(mockPlayback.changeSubtitleStream).toHaveBeenCalledTimes(3);
});

test('subtitle text that arrives after Off is not shown', async () => {
	mockPlayback.getPlaybackInfo.mockResolvedValue({...info, subtitleStreams: [{index: 0, isTextBased: true}]});
	let answer;
	mockPlayback.fetchSubtitleData.mockReturnValue(new Promise((resolve) => {
		answer = resolve;
	}));
	await open();
	await act(async () => player.subtitle(0));
	await act(async () => player.subtitle(-1));
	await act(async () => answer({TrackEvents: [{StartPositionTicks: 0, EndPositionTicks: 1e12, Text: 'LATE LINE'}]}));
	await settle(1100);
	expect(document.body.textContent).not.toContain('LATE LINE');
});

test('All episodes asks again after a failed list', async () => {
	mockGetEpisodes.mockRejectedValueOnce(new Error('offline'));
	// A series of its own, since lists are kept between players.
	await open({item: {...episode, SeriesId: 'unloaded'}});
	await act(async () => player.episodes());
	await settle(100);
	expect(player.state().episodesFailed).toBe(true);
	await act(async () => player.episodes());
	await settle(100);
	expect(player.state()).toMatchObject({episodesFailed: false, episodes: [{Id: 'e9'}]});
});

test('a skip prompt does not make the player busy', async () => {
	mockPromptShown = true;
	await open();
	expect(player.state()).toMatchObject({busy: false, prompt: true});
	act(() => player.controls());
	expect(player.state().prompt).toBe(false);
});

const burnIns = [{index: 4, isBurnIn: true}, {index: 5, isBurnIn: true}];
const later = () => {
	const answer = {};
	answer.promise = new Promise((resolve, reject) => Object.assign(answer, {resolve, reject}));
	return answer;
};
const choose = async (kind, index) => {
	await act(async () => player[kind](index));
	await settle(100);
};
const openBurnedIn = async (subtitleStreams, props) => {
	mockPlayback.getPlaybackInfo.mockResolvedValue({...info, subtitleStreams});
	mockPlayback.changeSubtitleStream.mockResolvedValue({...info, url: 'http://server/burned'});
	await open(props);
	await act(async () => player.subtitle(4));
	await settle(5000);
};

test('a refused subtitle switch sends one request, also when the start track never loaded', async () => {
	jest.spyOn(console, 'error').mockImplementation(() => {});
	mockStartSubtitle = burnIns[0];
	mockPlayback.getPlaybackInfo.mockResolvedValueOnce({...info, subtitleStreams: burnIns}).mockRejectedValueOnce(new Error('offline'));
	await open();
	expect(player.state().subtitleIndex).toBe(-1);
	mockPlayback.changeSubtitleStream.mockRejectedValue(new Error('offline'));
	await choose('subtitle', 5);
	expect(mockPlayback.changeSubtitleStream).toHaveBeenCalledTimes(1);
	expect(player.state().subtitleIndex).toBe(-1);
});

test('a burned in track stays removable when Off is refused after a newer choice', async () => {
	jest.spyOn(console, 'error').mockImplementation(() => {});
	await openBurnedIn([burnIns[0], {index: 6, isTextBased: true}]);
	const off = later();
	mockPlayback.changeSubtitleStream.mockReturnValueOnce(off.promise).mockRejectedValue(new Error('offline'));
	await choose('subtitle', -1);
	await choose('subtitle', 6);
	await act(async () => off.reject(new Error('offline')));
	await settle(100);
	expect(player.state().subtitleIndex).toBe(4);
	mockPlayback.changeSubtitleStream.mockClear().mockResolvedValue({...info, url: 'http://server/clean'});
	await choose('subtitle', -1);
	expect(mockPlayback.changeSubtitleStream.mock.calls[0][0]).toBe(-1);
});

test('Off right after a burn in choice keeps the film position and ends with no subtitle', async () => {
	mockPlayback.getPlaybackInfo.mockResolvedValue({...info, subtitleStreams: burnIns});
	mockPlayback.changeSubtitleStream
		.mockResolvedValueOnce({...info, url: 'http://server/burned'})
		.mockResolvedValueOnce({...info, url: 'http://server/clean'});
	await open();
	const prepared = later();
	mockVideo.avplayPrepare.mockReturnValueOnce(prepared.promise);
	await choose('subtitle', 4);
	// AVPlay has no position while it opens.
	mockAv.ms = 0;
	await choose('subtitle', -1);
	expect(player.state().subtitleIndex).toBe(-1);
	expect(mockPlayback.changeSubtitleStream).toHaveBeenCalledTimes(1);
	await act(async () => prepared.resolve());
	await settle(5000);
	expect(mockPlayback.changeSubtitleStream.mock.calls.map(([index]) => index)).toEqual([4, -1]);
	expect(mockVideo.avplayOpen.mock.calls.slice(-1)[0][0]).toBe('http://server/clean');
	expect(mockPlayback.reportStart.mock.calls.slice(-1)[0][0]).toBe(1000000000);
	expect(player.state().subtitleIndex).toBe(-1);
	mockAv.ms = 100000;
});

const threeStreams = [...audioStreams, {index: 3, codec: 'aac'}];
const threeChoices = async () => {
	mockPlayback.getPlaybackInfo.mockResolvedValue({...info, audioStreams: threeStreams});
	await open();
	const first = later();
	mockPlayback.changeAudioStream.mockReturnValueOnce(first.promise);
	for (const index of [2, 3, 1]) await choose('audio', index);
	await choose('audio', 3);
	expect(player.state().audioIndex).toBe(3);
	return first;
};

test('quick audio choices run one at a time and end with the last one', async () => {
	const first = await threeChoices();
	mockPlayback.changeAudioStream.mockResolvedValue({...info, url: 'http://server/last'});
	await act(async () => first.resolve({...info, url: 'http://server/second'}));
	await settle(5000);
	expect(mockPlayback.changeAudioStream.mock.calls.map(([index]) => index)).toEqual([2, 3]);
	expect(mockVideo.avplayOpen.mock.calls.slice(-1)[0][0]).toBe('http://server/last');
	expect(player.state().audioIndex).toBe(3);
});

test('a refused first audio choice still runs the last one', async () => {
	jest.spyOn(console, 'error').mockImplementation(() => {});
	const first = await threeChoices();
	mockPlayback.changeAudioStream.mockResolvedValue({...info, url: 'http://server/last'});
	await act(async () => first.reject(new Error('offline')));
	await settle(5000);
	expect(mockVideo.avplayOpen.mock.calls.slice(-1)[0][0]).toBe('http://server/last');
	expect(player.state().audioIndex).toBe(3);
});

test('a choice that waits is dropped when the viewer leaves', async () => {
	const view = await open();
	const first = later();
	mockPlayback.changeAudioStream.mockReturnValueOnce(first.promise);
	await choose('audio', 2);
	await choose('audio', 1);
	await act(async () => player.back());
	view.unmount();
	await act(async () => first.resolve({...info, url: 'http://server/second'}));
	await settle(40000);
	expect(mockPlayback.changeAudioStream).toHaveBeenCalledTimes(1);
});

test('a switch that never answers does not block the next one, and stays away when it does', async () => {
	await open();
	const first = later();
	mockPlayback.changeAudioStream.mockReturnValueOnce(first.promise).mockResolvedValue({...info, url: 'http://server/next'});
	await choose('audio', 2);
	await choose('audio', 1);
	await settle(31000);
	expect(mockPlayback.changeAudioStream).toHaveBeenCalledTimes(2);
	const opened = mockVideo.avplayOpen.mock.calls.length;
	await act(async () => first.resolve({...info, url: 'http://server/late'}));
	await settle(1000);
	expect(mockVideo.avplayOpen.mock.calls).toHaveLength(opened);
	expect(player.state().audioIndex).toBe(1);
});

test('a start track that never maps does not show over Off', async () => {
	const embedded = {index: 3, isEmbeddedNative: true, isTextBased: true};
	mockStartSubtitle = embedded;
	mockPlayback.getPlaybackInfo.mockResolvedValue({...info, playMethod: 'DirectPlay', subtitleStreams: [embedded]});
	await open();
	await choose('subtitle', -1);
	await settle(8000);
	// The player looks for the start track again with each report of the time.
	await act(async () => listener().oncurrentplaytime(9000));
	expect(mockPlayback.fetchSubtitleData).not.toHaveBeenCalled();
});

test('two refused audio choices leave the track that plays checked', async () => {
	jest.spyOn(console, 'error').mockImplementation(() => {});
	mockPlayback.getPlaybackInfo.mockResolvedValue({...info, audioStreams: [...audioStreams, {index: 3, codec: 'aac'}]});
	await open();
	const answers = [later(), later()];
	mockPlayback.changeAudioStream.mockReturnValueOnce(answers[0].promise).mockReturnValueOnce(answers[1].promise);
	await choose('audio', 2);
	await choose('audio', 3);
	for (const answer of answers) await act(async () => answer.reject(new Error('offline')));
	expect(player.state().audioIndex).toBe(1);
});

test('a subtitle choice during a live reconnect keeps the held retry', async () => {
	mockPlayback.getPlaybackInfo.mockResolvedValue({...info, subtitleStreams: burnIns});
	await open({item: channel});
	act(() => listener().oncurrentplaytime(1000));
	mockPlayback.getPlaybackInfo.mockRejectedValue(new Error('offline'));
	act(() => listener().onbufferingstart());
	await settle(9000);
	const tried = mockPlayback.getPlaybackInfo.mock.calls.length;
	await choose('subtitle', 4);
	await settle(11000);
	expect(mockPlayback.getPlaybackInfo.mock.calls.length).toBeGreaterThan(tried);
});

test('a reopen that ends after the channel changed leaves the new one alone', async () => {
	await open({item: channel});
	act(() => listener().oncurrentplaytime(1000));
	const prepared = later();
	mockVideo.avplayPrepare.mockReturnValueOnce(prepared.promise);
	act(() => listener().onbufferingstart());
	await settle(9000);
	mockRerender({...channel, Id: 'c2'});
	await settle(4000);
	const started = mockPlayback.reportStart.mock.calls.length;
	await act(async () => prepared.resolve());
	await settle(4000);
	expect(mockPlayback.reportStart).toHaveBeenCalledTimes(started);
});

const playFor = async (seconds) => {
	for (let i = 1; i <= seconds; i++) {
		mockAv.ms = 100000 + i * 1000;
		await act(async () => listener().oncurrentplaytime(mockAv.ms));
		await settle(1000);
	}
	mockAv.ms = 100000;
};
const loaders = () => Array.from(document.querySelectorAll('[data-loading]')).map((el) => el.dataset.loading);

test('a film that loads has one title screen, and buffering during play one plate', async () => {
	mockPlayback.getPlaybackInfo.mockReturnValue(new Promise(() => {}));
	const view = await open();
	expect(loaders()).toEqual(['title']);
	view.unmount();
	mockPlayback.getPlaybackInfo.mockResolvedValue(info);
	await open();
	expect(loaders()).toEqual([]);
	await playFor(2);
	await act(async () => listener().onbufferingstart());
	await settle(100);
	expect(loaders()).toEqual(['plate']);
	await act(async () => listener().onbufferingcomplete());
	await settle(100);
	expect(loaders()).toEqual([]);
});

test('a live channel that loads is left to the fast page, and has its own screen without one', async () => {
	mockPlayback.getPlaybackInfo.mockReturnValue(new Promise(() => {}));
	const view = await open({item: channel});
	expect(loaders()).toEqual([]);
	view.unmount();
	await open({item: channel, overPlayer: undefined});
	expect(loaders()).toEqual(['title']);
});

const startsBuffering = () => mockVideo.avplayPrepare.mockImplementation(async () => {
	listener().onbufferingstart();
});
const buffer = async (on) => {
	await act(async () => listener()[on ? 'onbufferingstart' : 'onbufferingcomplete']());
	await settle(100);
};

test.each([['film', movie, ['title']], ['live channel', channel, []]])('a %s that starts to buffer before its stream runs keeps the start screen', async (name, item, shown) => {
	startsBuffering();
	await open({item});
	expect(loaders()).toEqual(shown);
	expect(player.state().loading).toBe(true);
	await buffer(false);
	expect(loaders()).toEqual([]);
	expect(player.state().loading).toBe(false);
	await buffer(true);
	expect(loaders()).toEqual(['plate']);
});

test('a first buffering that does not end gives way to the reconnect plate of the live recovery', async () => {
	startsBuffering();
	await open({item: channel});
	for (let i = 0; i < 60 && !loaders().length; i++) await settle(1000);
	expect(loaders()).toEqual(['plate']);
	expect(document.querySelector('[data-loading]').textContent).toContain('Reconnecting');
});

test('a film that fails shows its error without a loading sign', async () => {
	mockPlayback.getPlaybackInfo.mockRejectedValue(new Error('no'));
	await open();
	expect(document.body.textContent).toContain('Playback Error');
	expect(loaders()).toEqual([]);
});

test.each([['film', movie], ['live channel', channel]])('a %s whose position runs is not covered when no complete event came', async (name, item) => {
	startsBuffering();
	await open({item});
	await playFor(3);
	expect({loaders: loaders(), loading: player.state().loading}).toEqual({loaders: ['plate'], loading: false});
});

test('a stall of the film before does not cover the next one', async () => {
	const view = await open();
	await playFor(2);
	await buffer(true);
	view.rerender(<Player item={other} onBack={() => {}} overPlayer={overPlayer} />);
	await settle(4000);
	expect(loaders()).toEqual([]);
});

test('a buffering right after the load, before any position, still belongs to the start', async () => {
	await open();
	await buffer(true);
	expect(loaders()).toEqual(['title']);
	await buffer(false);
	await buffer(true);
	expect(loaders()).toEqual(['plate']);
});

test('a failed channel that is tried again has its start again', async () => {
	jest.spyOn(console, 'error').mockImplementation(() => {});
	mockPlayback.getPlaybackInfo.mockRejectedValueOnce(new Error('no'));
	await open({item: channel});
	expect(document.body.textContent).toContain('Failed to play One');
	expect(loaders()).toEqual([]);
	startsBuffering();
	await act(async () => player.pause());
	await settle(4000);
	expect({loading: player.state().loading, loaders: loaders()}).toEqual({loading: true, loaders: []});
});
