import * as playback from './playback';
import * as jellyfinApi from './jellyfinApi';
import {reopenLiveChannel} from '../views/Player/useLiveRecovery';

jest.mock('./jellyfinApi', () => {
	const server = {
		getPlaybackInfo: jest.fn(), closeLiveStream: jest.fn(), reportPlaybackStopped: jest.fn(), stopActiveEncodings: jest.fn()
	};
	return {
		api: server,
		createApiForServer: () => server,
		getServerType: () => 'jellyfin',
		getServerUrl: () => 'http://server',
		getApiKey: () => 'key',
		getDeviceId: () => 'device',
		getTokenParam: () => 'ApiKey'
	};
});
jest.mock('./deviceProfile', () => ({
	getDeviceProfile: async () => ({}),
	getDeviceCapabilities: async () => ({})
}));
jest.mock('./video', () => ({
	getPlayMethod: () => 'DirectPlay',
	getMimeType: () => 'video/mp2t',
	isAudioStreamPlayable: () => true,
	canRenderEmbeddedPgsInBand: () => false
}));
jest.mock('./storage', () => ({getFromStorage: async () => ({})}));
jest.mock('./serverLogger', () => ({serverLogger: {playback: jest.fn()}}));
jest.mock('./systemVolume', () => ({getVolumeState: jest.fn(), lastVolumeState: () => null}));
jest.mock('../platform', () => ({isVega: () => false, isXbox: () => false}));

const {api} = jellyfinApi;
const channel = (Id) => ({Id, Type: 'TvChannel'});
const movie = {Id: 'movie', Type: 'Movie'};
const answers = {};
let wanted;

// Asks as the player does, which knows only one start as the current one.
const ask = (item) => {
	wanted = item.Id;
	return playback.getPlaybackInfo(item.Id, {item, isCurrent: () => wanted === item.Id});
};
const answer = async (id) => {
	while (!answers[id]) await Promise.resolve();
	answers[id]({PlaySessionId: `session-${id}`, MediaSources: [{Id: id, LiveStreamId: `live-${id}`, SupportsDirectPlay: true, Container: 'ts', MediaStreams: []}]});
};

beforeEach(async () => {
	await playback.reportStop(0);
	jest.clearAllMocks();
	Object.keys(answers).forEach((id) => delete answers[id]);
	api.getPlaybackInfo.mockImplementation((id) => new Promise((resolve) => { answers[id] = resolve; }));
	api.closeLiveStream.mockResolvedValue(null);
	api.reportPlaybackStopped.mockResolvedValue(null);
	api.stopActiveEncodings.mockResolvedValue(null);
});

test.each([['channel', channel('b')], ['film', movie]])('the late answer for a %s closes its own stream and leaves the session that plays', async (name, late) => {
	const loadingLate = ask(late);
	const loading = ask(channel('c'));
	await answer('c');
	await loading;
	await answer(late.Id);
	await loadingLate;
	expect(api.closeLiveStream.mock.calls).toEqual([[`live-${late.Id}`]]);
	expect(playback.getCurrentSession().itemId).toBe('c');
	await playback.reportStop(0);
	expect(api.reportPlaybackStopped.mock.calls.map(([{ItemId}]) => ItemId)).toEqual(['c']);
	expect(api.closeLiveStream.mock.calls).toEqual([[`live-${late.Id}`], ['live-c']]);
});

test('a late answer that comes first does not become the session either', async () => {
	const loadingLate = ask(channel('b'));
	const loading = ask(channel('c'));
	await answer('b');
	await loadingLate;
	expect(playback.getCurrentSession()).toBeNull();
	await answer('c');
	await loading;
	expect(api.closeLiveStream.mock.calls).toEqual([['live-b']]);
	expect(playback.getCurrentSession().itemId).toBe('c');
});

test('a channel that was reconnecting when the viewer left it does not become the session', async () => {
	wanted = 'b';
	const reconnecting = reopenLiveChannel(
		{item: channel('b'), directAllowed: true, wasDirectPlay: true, positionTicks: 0, isCurrent: () => wanted === 'b'},
		{disableDirectPlay: false, forceTranscode: false}
	);
	const loading = ask(channel('c'));
	await answer('c');
	await loading;
	await answer('b');
	await reconnecting;
	expect(api.closeLiveStream.mock.calls).toEqual([['live-b']]);
	expect(playback.getCurrentSession().itemId).toBe('c');
});

test('a late answer of Plex ends its own play session, which would keep its transcoder', async () => {
	const onPlex = {...movie, _serverType: 'plex', _serverUrl: 'http://plex', _serverAccessToken: 'token', _serverUserId: 'u1'};
	const loadingLate = ask(onPlex);
	const loading = ask(channel('c'));
	await answer('c');
	await loading;
	await answer('movie');
	await loadingLate;
	expect(api.reportPlaybackStopped.mock.calls.map(([{PlaySessionId}]) => PlaySessionId)).toEqual(['session-movie']);
	expect(api.stopActiveEncodings).toHaveBeenCalledWith('session-movie');
	expect(playback.getCurrentSession().itemId).toBe('c');
});

test('without the check the last answer becomes the session, as before', async () => {
	const first = playback.getPlaybackInfo('b', {item: channel('b')});
	await answer('b');
	await first;
	const second = playback.getPlaybackInfo('c', {item: channel('c')});
	await answer('c');
	await second;
	expect(api.getPlaybackInfo).toHaveBeenCalledTimes(2);
	expect(api.closeLiveStream.mock.calls).toEqual([['live-b']]);
	expect(playback.getCurrentSession().itemId).toBe('c');
});

test.each([
	['audio', (isCurrent) => playback.changeAudioStream(2, 0, isCurrent)],
	['subtitle', (isCurrent) => playback.changeSubtitleStream(2, isCurrent)]
])('a late %s switch after leaving closes its stream and does not become the session', async (name, change) => {
	const loading = ask(channel('b'));
	await answer('b');
	await loading;
	delete answers.b;
	const switching = change(() => false);
	await answer('b');
	await switching;
	expect(api.closeLiveStream.mock.calls).toEqual([['live-b']]);
	expect(playback.getCurrentSession().playSessionId).toBe('session-b');
});
