import {renderHook, act} from '@testing-library/react';

import {api} from '../../services/jellyfinApi';
import useChannelCarousel from './useChannelCarousel';

jest.mock('@enact/spotlight', () => ({focus: () => {}}));

jest.mock('../../services/jellyfinApi', () => ({
	getServerUrl: () => 'http://server',
	api: {getLiveTvChannels: jest.fn(() => Promise.resolve({Items: []}))}
}));

const mockSetChannelFavorite = jest.fn();
jest.mock('../../services/channelCarouselPrewarm', () => ({
	createChannelCarouselPrewarm: () => ({store: {setChannelFavorite: mockSetChannelFavorite}, tuned: () => {}, dispose: () => {}})
}));

jest.mock('../../services/liveTvLastChannel', () => ({setLiveTvLastChannelId: () => {}}));

const channelA = {Id: 'a', Name: 'Channel A', Type: 'TvChannel'};
const channelB = {Id: 'b', Name: 'Channel B', Type: 'TvChannel'};
const lineup = [channelA, channelB];

const setup = () => {
	const onSwitchChannel = jest.fn();
	const props = {
		item: channelA,
		isLiveTV: true,
		liveTvChannels: lineup,
		sortBy: 'number',
		error: null,
		controlsVisible: false,
		showControls: () => {},
		hideControls: () => {},
		setFocusRow: () => {},
		onSwitchChannel
	};
	const {result, rerender} = renderHook((current) => useChannelCarousel(current), {initialProps: props});
	const update = (changes) => {
		Object.assign(props, changes);
		rerender({...props});
	};
	act(() => result.current.openCarousel());
	act(() => result.current.carouselProps.onSelect(channelB));
	return {result, update, onSwitchChannel};
};

afterEach(() => jest.useRealTimers());

test('a channel that starts playing closes the carousel', () => {
	const {result, update, onSwitchChannel} = setup();
	expect(onSwitchChannel).toHaveBeenCalledWith(channelB);
	update({item: channelB});
	act(() => result.current.markChannelPlaying());
	expect(result.current.carouselProps).toBe(null);
});

test('a channel that fails plays the previous one again and keeps the carousel up on it', () => {
	const {result, update, onSwitchChannel} = setup();
	update({item: channelB});
	update({error: 'API Error: 500'});
	expect(onSwitchChannel).toHaveBeenLastCalledWith(channelA);
	const props = result.current.carouselProps;
	expect(props).not.toBe(null);
	expect(props.selectionRevision).toBe(1);
	expect(props.notice.message).toBe('Failed to play Channel B');

	update({item: channelA});
	update({error: null});
	act(() => result.current.markChannelPlaying());
	expect(result.current.carouselProps).not.toBe(null);
	expect(onSwitchChannel).toHaveBeenCalledTimes(2);
});

test('an error left over from the channel before doesnt fail the switch, a new one does', () => {
	const {update, onSwitchChannel} = setup();
	update({item: channelB, error: 'old error'});
	expect(onSwitchChannel).toHaveBeenCalledTimes(1);
	update({error: 'new error'});
	expect(onSwitchChannel).toHaveBeenLastCalledWith(channelA);
});

test('a switch that never starts playing fails after the timeout', () => {
	jest.useFakeTimers();
	const {update, onSwitchChannel} = setup();
	update({item: channelB});
	act(() => jest.advanceTimersByTime(35000));
	expect(onSwitchChannel).toHaveBeenLastCalledWith(channelA);
});

test('picking another channel while a switch is running does nothing', () => {
	const {result, onSwitchChannel} = setup();
	act(() => result.current.carouselProps.onSelect(channelA));
	expect(onSwitchChannel).toHaveBeenCalledTimes(1);
});

test('a favorite set in the player shows in the lineup and the warm guide data', () => {
	const {result} = setup();
	act(() => result.current.markChannelFavorite('b', true));
	expect(result.current.carouselProps.channels.find((channel) => channel.Id === 'b').UserData.IsFavorite).toBe(true);
	expect(result.current.carouselProps.channels.find((channel) => channel.Id === 'a').UserData).toBeUndefined();
	expect(mockSetChannelFavorite).toHaveBeenCalledWith('b', true);
});

describe('switchTo', () => {
	const channelC = {Id: 'c', Name: 'Channel C', Type: 'TvChannel'};
	const channelD = {Id: 'd', Name: 'Channel D', Type: 'TvChannel'};
	const setupPlaying = () => {
		const player = setup();
		player.update({item: channelB});
		act(() => player.result.current.markChannelPlaying());
		player.onSwitchChannel.mockClear();
		return player;
	};

	test('a channel outside the lineup brings its own, and channel up moves on in it', () => {
		const {result, update, onSwitchChannel} = setupPlaying();
		act(() => result.current.switchTo(channelC, [channelC, channelD]));
		expect(onSwitchChannel).toHaveBeenLastCalledWith(channelC, {lineup: [channelC, channelD]});
		update({item: channelC});
		act(() => result.current.markChannelPlaying());
		act(() => result.current.stepChannel(1));
		expect(onSwitchChannel).toHaveBeenLastCalledWith(channelD);
	});

	test('a channel that does not start hands back to the old channel and its lineup, with its name', () => {
		const {result, update, onSwitchChannel} = setupPlaying();
		act(() => result.current.switchTo(channelC, [channelC, channelD]));
		update({item: channelC});
		update({error: 'API Error: 500'});
		expect(result.current.notice.message).toBe('Failed to play Channel C');
		expect(onSwitchChannel).toHaveBeenLastCalledWith(channelB);
		update({item: channelB, error: null});
		act(() => result.current.markChannelPlaying());
		act(() => result.current.stepChannel(1));
		expect(onSwitchChannel).toHaveBeenLastCalledWith(channelA);
	});

	test('the last choice wins over a late failure of the one before it, and hands back to what played', () => {
		jest.useFakeTimers();
		const {result, update, onSwitchChannel} = setupPlaying();
		act(() => result.current.switchTo(channelC, [channelC, channelD]));
		act(() => { jest.advanceTimersByTime(20000); });
		act(() => result.current.switchTo(channelD, [channelC, channelD]));
		update({item: channelC, error: 'late'});
		act(() => { jest.advanceTimersByTime(20000); });
		expect(onSwitchChannel.mock.calls.map(([channel]) => channel.Id)).toEqual(['c', 'd']);
		expect(result.current.notice).toBeNull();
		update({item: channelD});
		update({error: 'API Error: 500'});
		expect(onSwitchChannel).toHaveBeenLastCalledWith(channelB);
	});

	test('the bouquet of the choice becomes the lineup, also when the old one holds the channel or it plays already', () => {
		const {result, update, onSwitchChannel} = setupPlaying();
		act(() => result.current.switchTo(channelB, [channelB, channelC]));
		expect(onSwitchChannel).not.toHaveBeenCalled();
		act(() => result.current.stepChannel(1));
		expect(onSwitchChannel).toHaveBeenLastCalledWith(channelC);
		update({item: channelC});
		act(() => result.current.markChannelPlaying());
		act(() => result.current.switchTo(channelB, [channelB, channelD]));
		expect(result.current.lineup).toEqual([channelB, channelD]);
		update({item: channelB});
		update({error: 'API Error: 500'});
		expect(result.current.lineup).toEqual([channelB, channelC]);
	});

	test('back to the channel that has not ended yet plays it again and leaves no switch that could fail', () => {
		jest.useFakeTimers();
		const {result, onSwitchChannel} = setupPlaying();
		act(() => result.current.switchTo(channelC, [channelC, channelD]));
		act(() => result.current.switchTo(channelB, lineup));
		expect(onSwitchChannel.mock.calls.map(([channel]) => channel.Id)).toEqual(['c', 'b']);
		act(() => { jest.advanceTimersByTime(60000); });
		expect(result.current.notice).toBeNull();
		act(() => result.current.stepChannel(1));
		expect(onSwitchChannel).toHaveBeenLastCalledWith(channelA);
	});
});

test('green makes the next channel group the lineup and plays its first channel', async () => {
	const news = {Id: 'n', Name: 'News', Type: 'TvChannel', Tags: ['News']};
	api.getLiveTvChannels.mockResolvedValueOnce({Items: [channelA, channelB, news]});
	const onSwitchChannel = jest.fn();
	const onGroupChange = jest.fn();
	const {result} = renderHook(() => useChannelCarousel({
		item: channelA, isLiveTV: true, liveTvChannels: lineup, sortBy: 'number', groupKey: 'all', error: null,
		controlsVisible: false, showControls: () => {}, hideControls: () => {}, setFocusRow: () => {},
		onSwitchChannel, onGroupChange
	}));
	await act(() => result.current.stepGroup(1));
	expect(onGroupChange).toHaveBeenCalledWith('group:News');
	expect(onSwitchChannel).toHaveBeenCalledWith(news);
});
