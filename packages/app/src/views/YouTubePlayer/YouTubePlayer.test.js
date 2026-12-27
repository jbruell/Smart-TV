import {act, fireEvent, render, screen} from '@testing-library/react';

import * as remoteControl from '../../services/remoteControl';
import {attachTrailerStream, fetchVideoDetails, fetchVideoStream, watchManifestPlayback} from '../../services/youtubeTrailer';
import {keepScreenOn} from '../../services/video';
import YouTubePlayer from './YouTubePlayer';

// The app and the test runner each bring a React of their own.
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
jest.mock('../../platform', () => ({isTizen: () => true, getPlatform: () => 'tizen'}));
jest.mock('../../services/youtubeTrailer', () => ({
	attachTrailerStream: jest.fn(),
	fetchVideoDetails: jest.fn(),
	fetchVideoStream: jest.fn(),
	isManifestUrl: (url) => url.endsWith('.m3u8'),
	nativeManifestSkipped: () => false,
	needsHlsJs: () => false,
	watchManifestPlayback: jest.fn()
}));
jest.mock('../../services/video', () => ({keepScreenOn: jest.fn()}));
jest.mock('../../services/serverLogger', () => ({warn: () => {}, LOG_CATEGORIES: {}}));

const release = jest.fn();
const stopWatch = jest.fn();
let media;

const set = (video, values) => Object.assign(media.get(video) || media.set(video, {paused: true, currentTime: 0, duration: 600}).get(video), values);
const read = (video, name) => set(video, {})[name];

beforeAll(() => {
	const proto = window.HTMLMediaElement.prototype;
	['paused', 'currentTime', 'duration'].forEach((name) => {
		Object.defineProperty(proto, name, {
			configurable: true,
			get () { return read(this, name); },
			set (value) { set(this, {[name]: value}); }
		});
	});
	proto.play = function () {
		set(this, {paused: false});
		fireEvent.play(this);
		return Promise.resolve();
	};
	proto.pause = function () {
		if (read(this, 'paused')) return;
		set(this, {paused: true});
		fireEvent.pause(this);
	};
});

beforeEach(() => {
	media = new Map();
	jest.clearAllMocks();
	fetchVideoStream.mockImplementation((id, high, language, muxed) =>
		Promise.resolve({url: muxed ? 'muxed.mp4' : 'master.m3u8', audioLanguage: 'en'}));
	fetchVideoDetails.mockResolvedValue({title: 'A video'});
	attachTrailerStream.mockReturnValue(release);
	watchManifestPlayback.mockReturnValue(stopWatch);
});

const flush = () => act(async () => {
	for (let i = 0; i < 5; i++) await Promise.resolve();
});

const mount = async (props) => {
	const onClose = jest.fn();
	const view = render(<YouTubePlayer videoId="vid" startSeconds={30} onClose={onClose} {...props} />);
	await flush();
	return {...view, onClose, video: document.querySelector('video')};
};

const start = (video) => {
	set(video, {paused: false});
	fireEvent.play(video);
	fireEvent.playing(video);
};

const key = (keyCode) => {
	fireEvent.keyDown(document.body, {keyCode});
	fireEvent.keyUp(document.body, {keyCode});
};

const osd = () => screen.queryByTestId('youtube-osd');

test('resolves the video and attaches it at the start time', async () => {
	const {video} = await mount();
	expect(fetchVideoStream).toHaveBeenCalledWith('vid', true, '', false);
	expect(attachTrailerStream).toHaveBeenCalledWith(video, 'master.m3u8', expect.objectContaining({audioLanguage: 'en', startTime: 30}));
});

test('the remote toggles, plays, pauses, seeks within the video and stops', async () => {
	const {video, onClose} = await mount();
	start(video);
	key(13);
	expect(video.paused).toBe(true);
	key(10252);
	expect(video.paused).toBe(false);
	key(19);
	expect(video.paused).toBe(true);
	key(415);
	key(415);
	expect(video.paused).toBe(false);
	set(video, {currentTime: 100});
	key(37);
	expect(video.currentTime).toBe(90);
	key(417);
	expect(video.currentTime).toBe(100);
	set(video, {currentTime: 4});
	key(412);
	expect(video.currentTime).toBe(0);
	set(video, {currentTime: 595});
	key(39);
	expect(video.currentTime).toBe(600);
	key(413);
	key(413);
	expect(onClose).toHaveBeenCalledTimes(1);
});

test('handled keys stay off the screen below and Back passes through', async () => {
	await mount();
	const below = jest.fn();
	document.addEventListener('keydown', below);
	[13, 37, 38, 39, 40, 415, 19, 10252, 413, 412, 417].forEach(key);
	expect(below).not.toHaveBeenCalled();
	key(10009);
	expect(below).toHaveBeenCalledTimes(1);
	document.removeEventListener('keydown', below);
});

test('server play state commands drive the player until it unmounts', async () => {
	const {video, onClose, unmount} = await mount();
	start(video);
	const send = (Command, extra) => act(() => remoteControl.handleMessage({MessageType: 'Playstate', Data: {Command, ...extra}}));
	await send('Pause');
	expect(video.paused).toBe(true);
	await send('Unpause');
	expect(video.paused).toBe(false);
	await send('PlayPause');
	expect(video.paused).toBe(true);
	await send('Seek', {SeekPositionTicks: 900000000});
	expect(video.currentTime).toBe(90);
	await send('Rewind');
	expect(video.currentTime).toBe(80);
	await send('FastForward');
	expect(video.currentTime).toBe(90);
	await send('Stop');
	expect(onClose).toHaveBeenCalledTimes(1);
	unmount();
	await send('Seek', {SeekPositionTicks: 0});
	expect(video.currentTime).toBe(90);
});

test.each([
	['an hls.js fatal error', () => attachTrailerStream.mock.calls[0][2].onError()],
	['a stall', () => watchManifestPlayback.mock.calls[0][1].onStall()]
])('%s falls back once to the 360p file where it got to', async (name, fail) => {
	const {video} = await mount();
	set(video, {currentTime: 125});
	await act(async () => {
		fail();
		fail();
	});
	await flush();
	expect(fetchVideoStream.mock.calls.filter((call) => call[3])).toEqual([['vid', true, '', true]]);
	expect(release).toHaveBeenCalledTimes(1);
	expect(attachTrailerStream).toHaveBeenLastCalledWith(video, 'muxed.mp4', expect.objectContaining({startTime: 125}));
});

test('a manifest that never moved falls back to the start time', async () => {
	await mount();
	await act(async () => watchManifestPlayback.mock.calls[0][1].onStall());
	await flush();
	expect(attachTrailerStream.mock.calls[1][2].startTime).toBe(30);
});

test('a viewer who paused stays paused through the fallback', async () => {
	const {video} = await mount();
	start(video);
	key(19);
	attachTrailerStream.mockImplementationOnce((element) => {
		set(element, {paused: false});
		return release;
	});
	await act(async () => attachTrailerStream.mock.calls[0][2].onError());
	await flush();
	expect(video.paused).toBe(true);
});

test('pausing and seeking stop the stall watch, playing again starts a new one', async () => {
	const {video} = await mount();
	start(video);
	const watches = () => watchManifestPlayback.mock.calls.length;
	stopWatch.mockClear();
	key(19);
	expect(stopWatch).toHaveBeenCalled();
	const paused = watches();
	fireEvent.seeking(video);
	fireEvent.seeked(video);
	expect(watches()).toBe(paused);
	key(415);
	expect(watches()).toBe(paused + 1);
	stopWatch.mockClear();
	fireEvent.seeking(video);
	expect(stopWatch).toHaveBeenCalled();
	fireEvent.seeked(video);
	expect(watches()).toBe(paused + 2);
});

test.each([
	['the video cannot be resolved', async () => {
		fetchVideoStream.mockResolvedValue(null);
		return mount();
	}],
	['the fallback cannot be resolved', async () => {
		fetchVideoStream.mockResolvedValueOnce({url: 'master.m3u8'}).mockResolvedValueOnce(null);
		const view = await mount();
		await act(async () => attachTrailerStream.mock.calls[0][2].onError());
		return view;
	}],
	['the 360p file errors', async () => {
		fetchVideoStream.mockResolvedValue({url: 'muxed.mp4'});
		const view = await mount();
		fireEvent.error(view.video);
		return view;
	}]
])('shows an error and stays open when %s', async (name, arrange) => {
	const {onClose} = await arrange();
	await flush();
	expect(screen.getByRole('alert').textContent).toBe('Playback ErrorPress BACK to close');
	expect(onClose).not.toHaveBeenCalled();
});

test('OK on the error does not restart the failed stream', async () => {
	fetchVideoStream.mockResolvedValueOnce({url: 'master.m3u8'}).mockResolvedValueOnce(null);
	const {video} = await mount();
	start(video);
	await act(async () => attachTrailerStream.mock.calls[0][2].onError());
	await flush();
	key(13);
	expect(video.paused).toBe(true);
});

test('closes once when the video ends', async () => {
	const {video, onClose} = await mount();
	fireEvent.ended(video);
	fireEvent.ended(video);
	expect(onClose).toHaveBeenCalledTimes(1);
});

test('the OSD shows title, times and paused state and hides while playing', async () => {
	jest.useFakeTimers();
	const {video} = await mount();
	act(() => jest.advanceTimersByTime(10000));
	expect(osd()).toBeNull();
	start(video);
	expect(osd().textContent).toContain('A video');
	set(video, {currentTime: 65, duration: 3723});
	fireEvent.timeUpdate(video);
	expect(osd().textContent).toContain('1:05 / 1:02:03');
	expect(osd().dataset.paused).toBe('false');
	act(() => jest.advanceTimersByTime(3000));
	expect(osd()).toBeNull();
	key(19);
	act(() => jest.advanceTimersByTime(10000));
	expect(osd().dataset.paused).toBe('true');
	jest.useRealTimers();
});

test('a failed details lookup does not stop playback', async () => {
	fetchVideoDetails.mockRejectedValue(new Error('no'));
	await mount();
	expect(attachTrailerStream).toHaveBeenCalled();
	expect(screen.queryByRole('alert')).toBeNull();
});

test('keeps the screen on while playing and lets go of everything on unmount', async () => {
	const {video, unmount} = await mount();
	start(video);
	expect(keepScreenOn).toHaveBeenLastCalledWith(true);
	video.setAttribute('src', 'master.m3u8');
	stopWatch.mockClear();
	unmount();
	expect(release).toHaveBeenCalled();
	expect(stopWatch).toHaveBeenCalled();
	expect(video.hasAttribute('src')).toBe(false);
	expect(keepScreenOn).toHaveBeenLastCalledWith(false);
});

test.each([
	['a seek that never completes', (video) => fireEvent.seeking(video)],
	['a later seek that never completes', (video) => {
		start(video);
		Object.defineProperty(video, 'seeking', {value: true});
		fireEvent.seeking(video);
	}]
])('%s falls back after a while, not as soon as a slow one', async (name, seek) => {
	jest.useFakeTimers();
	const {video} = await mount();
	seek(video);
	act(() => jest.advanceTimersByTime(10000));
	expect(fetchVideoStream).toHaveBeenCalledTimes(1);
	await act(async () => jest.advanceTimersByTime(10000));
	await flush();
	expect(fetchVideoStream).toHaveBeenLastCalledWith('vid', true, '', true);
	jest.useRealTimers();
});

test.each([
	['completes', (video) => {
		fireEvent.seeking(video);
		fireEvent.seeked(video);
	}],
	['is made while paused', (video) => {
		start(video);
		key(19);
		fireEvent.seeking(video);
	}]
])('a seek that %s sets off no fallback', async (name, seek) => {
	jest.useFakeTimers();
	const {video} = await mount();
	seek(video);
	await act(async () => jest.advanceTimersByTime(60000));
	await flush();
	expect(fetchVideoStream).toHaveBeenCalledTimes(1);
	jest.useRealTimers();
});

test('a start seek that completes without playback starting is still watched', async () => {
	const {video} = await mount();
	watchManifestPlayback.mockClear();
	fireEvent.seeking(video);
	fireEvent.seeked(video);
	expect(watchManifestPlayback).toHaveBeenCalledTimes(1);
});

test('the 360p file is watched and a stall on it shows the error', async () => {
	fetchVideoStream.mockResolvedValue({url: 'muxed.mp4'});
	const {video} = await mount();
	// The pause the replaced stream raises arrives after the new one is attached.
	fireEvent.pause(video);
	stopWatch.mockClear();
	expect(watchManifestPlayback.mock.calls.length).toBeGreaterThan(1);
	act(() => watchManifestPlayback.mock.calls[watchManifestPlayback.mock.calls.length - 1][1].onStall());
	expect(screen.getByRole('alert')).not.toBeNull();
});

test('a key still held as the player closes stays off the screen below until let go', async () => {
	const {unmount} = await mount();
	const below = jest.fn();
	fireEvent.keyDown(document.body, {keyCode: 39});
	unmount();
	window.addEventListener('keydown', below, true);
	fireEvent.keyDown(document.body, {keyCode: 39});
	expect(below).not.toHaveBeenCalled();
	fireEvent.keyUp(document.body, {keyCode: 39});
	fireEvent.keyDown(document.body, {keyCode: 39});
	expect(below).toHaveBeenCalledTimes(1);
	window.removeEventListener('keydown', below, true);
});

describe('hls.js levels', () => {
	const {attachTrailerStream: attach} = jest.requireActual('../../services/youtubeTrailer');
	const hlsModule = jest.requireActual('hls.js');
	const Hls = hlsModule.default || hlsModule;

	const master = (codecs) => ['#EXTM3U'].concat(...codecs.map((codec, i) => [
		`#EXT-X-STREAM-INF:BANDWIDTH=${(i + 1) * 1000000},CODECS="${codec},mp4a.40.2",RESOLUTION=${(i + 1) * 320}x${(i + 1) * 180}`,
		`https://v/${i}.m3u8`
	])).join('\n');

	const levelsFor = (codecs) => new Promise((resolve) => {
		class Loader {
			constructor () { this.stats = {loading: {}, parsing: {}, buffering: {}}; }
			load (context, config, callbacks) {
				this.context = context;
				setTimeout(() => callbacks.onSuccess({url: context.url, data: master(codecs)}, this.stats, context, null));
			}
			abort () {}
			destroy () {}
		}
		let hls;
		class Probe extends Hls {
			static isSupported () { return true; }
			constructor (config) {
				super({...config, loader: Loader, autoStartLoad: false});
				hls = this;
			}
		}
		const detach = attach(document.createElement('video'), 'https://v/master.m3u8', {Hls: Probe});
		hls.on(Hls.Events.MANIFEST_PARSED, () => {
			const result = {codecs: hls.levels.map((level) => level.videoCodec), first: hls.firstAutoLevel};
			detach();
			resolve(result);
		});
	});

	beforeAll(() => {
		window.MediaSource = {isTypeSupported: () => true};
	});
	afterAll(() => {
		delete window.MediaSource;
	});

	const AVC = 'avc1.640028';
	const VP9 = 'vp09.00.40.08';

	test('only H.264 is left to switch to, and the start level is one of them', async () => {
		const {codecs, first} = await levelsFor([AVC, VP9, AVC, VP9, VP9]);
		expect(codecs).toEqual([AVC, AVC]);
		expect(codecs[first]).toBe(AVC);
	});

	test('a manifest without H.264 keeps its levels', async () => {
		expect((await levelsFor([VP9, VP9])).codecs).toEqual([VP9, VP9]);
	});
});

describe('a network drop under hls.js', () => {
	const {attachTrailerStream: attach} = jest.requireActual('../../services/youtubeTrailer');
	const NETWORK = {fatal: true, type: 'networkError'};

	const open = (bufferedEnd) => {
		let hls;
		class FakeHls {
			static isSupported () { return true; }
			static Events = {ERROR: 'error', MANIFEST_PARSED: 'parsed'};
			static ErrorTypes = {NETWORK_ERROR: 'networkError'};
			constructor () {
				this.handlers = {};
				this.startLoad = jest.fn();
				hls = this;
			}
			on (name, handler) { this.handlers[name] = handler; }
			loadSource () {}
			attachMedia () {}
			destroy () {}
		}
		const video = {currentTime: 10, buffered: {length: bufferedEnd ? 1 : 0, start: () => 0, end: () => video.end}, end: bufferedEnd};
		const onError = jest.fn();
		const detach = attach(video, 'master.m3u8', {Hls: FakeHls, onError});
		const fail = (data = NETWORK) => hls.handlers.error('error', data);
		return {hls, video, onError, detach, fail};
	};

	beforeEach(() => jest.useFakeTimers());
	afterEach(() => jest.useRealTimers());

	test('loads again after a moment while there is buffer, then reports once it is gone', () => {
		const {hls, video, onError, fail} = open(70);
		fail();
		fail();
		jest.advanceTimersByTime(1900);
		expect(hls.startLoad).not.toHaveBeenCalled();
		jest.advanceTimersByTime(100);
		expect(hls.startLoad).toHaveBeenCalledTimes(1);
		expect(onError).not.toHaveBeenCalled();
		video.currentTime = 69.8;
		fail();
		expect(onError).toHaveBeenCalledTimes(1);
	});

	test.each([
		['nothing is buffered yet', 0, NETWORK],
		['the media is at fault', 70, {fatal: true, type: 'mediaError'}]
	])('reports at once when %s', (name, bufferedEnd, data) => {
		const {hls, onError, fail} = open(bufferedEnd);
		fail(data);
		jest.advanceTimersByTime(5000);
		expect(onError).toHaveBeenCalledTimes(1);
		expect(hls.startLoad).not.toHaveBeenCalled();
	});

	test('a release drops the pending retry', () => {
		const {hls, detach, fail} = open(70);
		fail();
		detach();
		jest.advanceTimersByTime(5000);
		expect(hls.startLoad).not.toHaveBeenCalled();
	});
});

test('a stream that resolves after unmount is never attached', async () => {
	let resolve;
	fetchVideoStream.mockReturnValue(new Promise((done) => { resolve = done; }));
	const {unmount} = await mount();
	unmount();
	await act(async () => resolve({url: 'master.m3u8'}));
	expect(attachTrailerStream).not.toHaveBeenCalled();
});

test('a loading screen covers the start, a plate any later wait', async () => {
	fetchVideoDetails.mockResolvedValue({title: 'A video', lengthSeconds: 240});
	const {video} = await mount();
	const loader = () => document.querySelector('[data-loading]');
	expect(loader().dataset.loading).toBe('title');
	expect(loader().textContent.replace(/\s+/g, ' ')).toContain('A videoLoading · 4 min');
	expect(loader().querySelector('img').getAttribute('src')).toBe('https://i.ytimg.com/vi/vid/hqdefault.jpg');
	expect(osd()).toBeNull();
	start(video);
	expect(loader()).toBeNull();
	fireEvent.waiting(video);
	expect(loader().dataset.loading).toBe('plate');
	expect(osd().textContent).not.toContain('Loading...');
});
