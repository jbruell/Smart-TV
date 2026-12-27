import {getFromStorage, initStorage, saveToStorage} from '../services/storage';
import * as multiServerManager from '../services/multiServerManager';
import {api, initDeviceId, setAuth, setServer, setServerType} from '../services/jellyfinApi';
import {getBlockedRatings, loadParentalControls, parentalScopeKey, setParentalScope} from '../services/parentalControls';
import {isKidsMode} from '../utils/kidsMode';
import {channelComparator} from '../utils/liveTvGuide';
import {isSignInPinEnabled, refreshSignInPin, signInPinFor} from '../utils/signInPin';
import {isAuthRejection, profileUnrestricted} from '../utils/profileAccess';
import {isPlayableEpisode} from '../utils/nextEpisode';
import {parseEpisode, parseMovie, parseProgram, pickEpisode, tintOf} from './logic';

export const autoLoginOf = (settings) => (settings.alwaysAuthenticate === true
	? 'disabled'
	: settings.autoLoginBehavior || (settings.autoLogin === false ? 'disabled' : 'lastUser'));

const savedAccount = async (settings, behavior) => {
	if (behavior === 'currentUser' && settings.autoLoginUserId) {
		const all = await multiServerManager.getAllServersArray();
		const pinned = all.find((account) => account.serverId === settings.autoLoginServerId && account.userId === settings.autoLoginUserId);
		if (pinned) return pinned;
	}
	return multiServerManager.getActiveServer();
};

let hadSettings = false;
let saving = Promise.resolve();
export const saveSettings = (changes) => {
	const save = async () => {
		const stored = await getFromStorage('settings');
		// The TV answers a failed read with null or the raw text.
		if (stored ? typeof stored !== 'object' : hadSettings) throw new Error('The settings could not be read');
		const fastUnsynced = [...(stored?.fastUnsynced || []), ...Object.keys(changes)].filter((name, i, all) => all.indexOf(name) === i);
		const settings = {...stored, ...changes, fastUnsynced};
		if (await saveToStorage('settings', settings) === false) throw new Error('The settings could not be saved');
		return settings;
	};
	saving = saving.then(save, save);
	return saving;
};

// 'ok': signed in, the fast pages may show. 'login': the full app has to sign in first. 'app': this setup or
// profile stays with the full app. With `retry` the full app has just signed in, so a refusal is final, and
// 'offline' says that the server gave no answer.
export const restoreSession = async ({retry = false} = {}) => {
	await initStorage();
	await initDeviceId();
	const stored = await getFromStorage('settings');
	hadSettings = hadSettings || Boolean(stored);
	const settings = stored || {};
	const result = (status, profile = null) => ({status, user: profile, settings});
	const failed = result(retry ? 'app' : 'login');
	if (settings.fastStart === false || isKidsMode(settings)) return result('app');

	// Right after a sign-in it no longer matters how the next start signs in.
	const behavior = retry ? 'lastUser' : autoLoginOf(settings);
	const account = await savedAccount(settings, behavior);
	if (!account || behavior === 'disabled') return failed;
	const {url, userId, accessToken, serverType = 'jellyfin'} = account;
	const pin = signInPinFor(settings, userId);
	if (serverType !== 'jellyfin' || isSignInPinEnabled(pin)) return result('app');

	setServer(url);
	setServerType(serverType);
	setAuth(userId, accessToken);
	let user, serverPin;
	try {
		[user, serverPin] = await Promise.all([
			api.getUserConfiguration(),
			refreshSignInPin(pin, {serverUrl: url, accessToken, serverType}),
			loadParentalControls()
		]);
	} catch (err) {
		console.warn('[fast] The saved sign-in did not work:', err);
		return retry && !isAuthRejection(err) ? result('offline', {Id: userId}) : failed;
	}
	setParentalScope(parentalScopeKey(url, userId));
	const open = profileUnrestricted({
		kidsMode: false,
		pinEnabled: isSignInPinEnabled(serverPin),
		user,
		// The setting is where an older version kept the list.
		blockedRatings: [...getBlockedRatings(), ...(settings.blockedRatings || [])]
	});
	return result(open ? 'ok' : 'app', user);
};

const CHANNELS_PER_CALL = 50;
const NO_PROGRAMME = ['Sendepause', 'myTeamTV: Momentan kein Programm'];

export const loadGuide = async (from, to) => {
	const channels = ((await api.getLiveTvChannels())?.Items || []).sort(channelComparator('number'));
	const calls = [];
	for (let i = 0; i < channels.length; i += CHANNELS_PER_CALL) {
		const ids = channels.slice(i, i + CHANNELS_PER_CALL).map((channel) => channel.Id);
		calls.push(api.getLiveTvPrograms(ids, new Date(from), new Date(to), {fields: 'Overview,Genres'}));
	}
	const names = {};
	const programs = {};
	channels.forEach((channel) => {
		names[channel.Id] = channel.Name;
		programs[channel.Id] = [];
	});
	(await Promise.all(calls)).forEach((answer) => (answer?.Items || []).forEach((raw) => {
		if (!programs[raw.ChannelId] || NO_PROGRAMME.includes(raw.Name)) return;
		programs[raw.ChannelId].push(parseProgram({ChannelName: names[raw.ChannelId], ...raw}));
	}));
	Object.keys(programs).forEach((id) => programs[id].sort((a, b) => a.start - b.start));
	return {channels, programs};
};

// People and MediaStreams would make this answer seven times larger and take seconds.
const TITLES = {
	Recursive: true,
	Fields: 'Overview,Genres,DateCreated,Width',
	EnableImageTypes: 'Primary,Backdrop,Logo',
	ImageTypeLimit: 1,
	EnableTotalRecordCount: false
};
const loadTitles = async (query) => ((await api.getItems({...TITLES, ...query}))?.Items || []).map(parseMovie);

export const loadMovies = () => loadTitles({IncludeItemTypes: 'Movie'});

export const loadPerson = (id) => loadTitles({IncludeItemTypes: 'Movie,Series', PersonIds: id, SortBy: 'PremiereDate', SortOrder: 'Descending'});

const RESUME_LIMIT = 50;
const NEXT_WAIT_MS = 500;
const loadNext = async () => {
	try {
		const answers = await Promise.all([api.getResumeItems(RESUME_LIMIT), api.getNextUp()]);
		return [].concat(...answers.map((answer) => answer?.Items || []))
			.filter((raw) => raw.Type === 'Episode' && isPlayableEpisode(raw)).map(parseEpisode);
	} catch (err) {
		console.warn('[fast] The next episodes did not load:', err);
		return [];
	}
};

// Slow next episodes do not hold back the shows, `onLate` gets them afterwards.
export const loadShows = async (onLate) => {
	const loadingNext = loadNext();
	const libraries = ((await api.getLibraries())?.Items || []).filter((library) => library.CollectionType === 'tvshows');
	const isAnime = (library) => /anime/i.test(library.Name);
	const split = libraries.some(isAnime) && !libraries.every(isAnime);
	const showsIn = async (list) =>
		[].concat(...await Promise.all(list.map((library) => loadTitles({IncludeItemTypes: 'Series', ParentId: library.Id}))));
	const [shows, anime] = await Promise.all([
		showsIn(split ? libraries.filter((library) => !isAnime(library)) : libraries),
		split ? showsIn(libraries.filter(isAnime)) : null
	]);
	const next = await Promise.race([loadingNext, new Promise((resolve) => setTimeout(resolve, NEXT_WAIT_MS))]);
	if (next) return {shows, anime, next};
	loadingNext.then((late) => onLate?.({next: late}));
	return {shows, anime};
};

const TITLES_PER_CALL = 50;

// The cast of the whole library is large, so it comes in pieces with a pause before each one.
export const loadActors = async (pause) => {
	const actors = {};
	let items;
	for (let start = 0; !items || items.length === TITLES_PER_CALL; start += TITLES_PER_CALL) {
		await pause();
		items = (await api.getItems({
			IncludeItemTypes: 'Movie,Series', Recursive: true, Fields: 'People', SortBy: 'SortName', StartIndex: start, Limit: TITLES_PER_CALL,
			EnableUserData: false, EnableTotalRecordCount: false
		}))?.Items || [];
		items.forEach((raw) => {
			const cast = {};
			(raw.People || []).filter((person) => person.Type === 'Actor').forEach((person) => {
				cast[person.Id] = person;
			});
			Object.keys(cast).forEach((id) => {
				const {Name, PrimaryImageTag} = cast[id];
				actors[id] = actors[id] || {id, name: Name || '', tag: PrimaryImageTag, count: 0};
				actors[id].count++;
			});
		});
	}
	return Object.keys(actors).map((id) => actors[id]);
};

export const loadBoxes = async () => {
	const boxes = (await api.getItems({IncludeItemTypes: 'BoxSet', Recursive: true, SortBy: 'SortName', Fields: 'Overview', EnableTotalRecordCount: false}))?.Items || [];
	return Promise.all(boxes.map(async (raw) => {
		const inside = await api.getItems({ParentId: raw.Id, SortBy: 'PremiereDate', EnableImages: false, EnableUserData: false}).catch(() => null);
		return {
			id: raw.Id,
			title: (raw.Name || '').replace(' Collection', ''),
			tint: tintOf(raw),
			items: (inside?.Items || []).map((item) => item.Id),
			raw
		};
	}));
};

export const loadDetails = async (id) => {
	const [raw, similar] = await Promise.all([
		api.getItemForDetail(id),
		api.getSimilar(id, 8).catch(() => null)
	]);
	return {
		cast: (raw.People || []).filter((person) => person.Type === 'Actor').slice(0, 10)
			.map((person) => ({id: person.Id, name: person.Name, role: person.Role || '', tag: person.PrimaryImageTag})),
		similar: (similar?.Items || []).map((item) => item.Id),
		raw
	};
};

export const loadShow = async (id) => {
	const [details, answer, nextUp] = await Promise.all([
		loadDetails(id),
		api.getEpisodes(id),
		api.getNextUp(1, id).catch(() => null)
	]);
	const order = (episode) => episode.season || Infinity;
	const episodes = (answer?.Items || []).filter(isPlayableEpisode).map(parseEpisode)
		.sort((a, b) => (order(a) === order(b) ? (a.number || 0) - (b.number || 0) : order(a) - order(b)));
	return {...details, episodes, play: pickEpisode(episodes, nextUp?.Items?.[0]?.Id)};
};
