// SettingsContext is read only for its list of synced keys, so React and storage stay out.
jest.mock('react/jsx-dev-runtime', () => ({}));
jest.mock('react', () => ({createContext: () => ({})}));
jest.mock('../services/storage', () => ({}));
jest.mock('../services/seerrApi', () => ({}));

import {
	channelStartAllowed, COLD_START_WINDOW_MS, createRelaunchFilter, hubIsRoot, isAuthRejection, MERGE_WINDOW_MS,
	profileUnrestricted, readUnrestrictedMark, relaunchAction, saveUnrestrictedMark, youTubeAllowed
} from './tvHubRoot';
import {defaultSettings} from '../context/defaultSettings';
import {SYNCABLE_KEYS} from '../context/SettingsContext';

describe('hub settings', () => {
	test('ship off, with the agreed defaults', () => {
		expect(defaultSettings).toMatchObject({
			hubEnabled: false, hubGallery: false, hubWall: 'auto', hubSimpleTransition: false,
			hubGroup: 'favorites', hubConference: 'Konferenz', hubNotices: true
		});
	});

	test('stay on this TV and never sync', () => {
		expect(SYNCABLE_KEYS.filter((key) => key.indexOf('hub') === 0)).toEqual([]);
	});
});

describe('hubIsRoot', () => {
	test('is Home unless the hub is on and has not failed', () => {
		expect(hubIsRoot(defaultSettings, false)).toBe(false);
		expect(hubIsRoot({hubEnabled: true}, false)).toBe(true);
		expect(hubIsRoot({hubEnabled: true}, true)).toBe(false);
		expect(hubIsRoot({hubEnabled: 'true'}, false)).toBe(false);
		expect(hubIsRoot(null, false)).toBe(false);
	});
});

describe('isAuthRejection', () => {
	test('only 401 and 403 drop the stored sign-in', () => {
		expect(isAuthRejection({status: 401})).toBe(true);
		expect(isAuthRejection({response: {status: 403}})).toBe(true);
		expect(isAuthRejection({status: 500})).toBe(false);
		expect(isAuthRejection(new Error('network'))).toBe(false);
		expect(isAuthRejection(null)).toBe(false);
	});
});

describe('channelStartAllowed', () => {
	test('kids mode and any open gate refuse a channel', () => {
		expect(channelStartAllowed({kidsMode: false, gateActive: false})).toBe(true);
		expect(channelStartAllowed({kidsMode: true, gateActive: false})).toBe(false);
		expect(channelStartAllowed({kidsMode: false, gateActive: true})).toBe(false);
	});
});

describe('relaunchAction', () => {
	test('never interrupts playback on screen', () => {
		expect(relaunchAction({hidden: false, playing: true})).toBe('none');
	});
	test('goes to the root when the page never left', () => {
		expect(relaunchAction({hidden: false, playing: false})).toBe('root');
	});
	test('runs the full steps after the page was hidden, playing or not', () => {
		expect(relaunchAction({hidden: true, playing: false})).toBe('full');
		expect(relaunchAction({hidden: true, playing: true})).toBe('full');
	});
});

describe('createRelaunchFilter', () => {
	test('drops a relaunch in the cold start window and merges close ones', () => {
		const accept = createRelaunchFilter(0);
		expect(accept(COLD_START_WINDOW_MS - 1)).toBe(false);
		expect(accept(COLD_START_WINDOW_MS)).toBe(true);
		expect(accept(COLD_START_WINDOW_MS + MERGE_WINDOW_MS - 1)).toBe(false);
		expect(accept(COLD_START_WINDOW_MS + MERGE_WINDOW_MS)).toBe(true);
	});
});

describe('unrestricted mark and YouTube', () => {
	const user = {Id: 'u1', Policy: {}};
	const free = {kidsMode: false, pinEnabled: false, user, blockedRatings: []};

	test('a profile with any restriction is not unrestricted', () => {
		expect(profileUnrestricted(free)).toBe(true);
		expect(profileUnrestricted({...free, kidsMode: true})).toBe(false);
		expect(profileUnrestricted({...free, pinEnabled: true})).toBe(false);
		expect(profileUnrestricted({...free, blockedRatings: ['R']})).toBe(false);
		expect(profileUnrestricted({...free, user: {Id: 'u1', Policy: {AccessSchedules: [{}]}}})).toBe(false);
		expect(profileUnrestricted({...free, user: {Id: 'u1', Policy: {MaxParentalRating: 12}}})).toBe(false);
		expect(profileUnrestricted({...free, user: {Id: 'u1', Policy: {BlockedTags: ['x']}}})).toBe(false);
		expect(profileUnrestricted({...free, user: null})).toBe(false);
	});

	test('the mark belongs to one user and a missing or broken one locks', () => {
		const storage = window.localStorage;
		storage.clear();
		expect(readUnrestrictedMark('u1')).toBe(false);
		saveUnrestrictedMark('u1', true);
		expect(readUnrestrictedMark('u1')).toBe(true);
		expect(readUnrestrictedMark('u2')).toBe(false);
		expect(readUnrestrictedMark(null)).toBe(false);
		saveUnrestrictedMark('u1', false);
		expect(readUnrestrictedMark('u1')).toBe(false);
		storage.setItem('moonfin_hubUnrestricted', '{broken');
		expect(readUnrestrictedMark('u1')).toBe(false);
	});

	test('YouTube is off in kids mode, and in the shell only with the mark', () => {
		expect(youTubeAllowed({kidsMode: false, shell: false, unrestrictedMark: false})).toBe(true);
		expect(youTubeAllowed({kidsMode: true, shell: false, unrestrictedMark: true})).toBe(false);
		expect(youTubeAllowed({kidsMode: false, shell: true, unrestrictedMark: false})).toBe(false);
		expect(youTubeAllowed({kidsMode: false, shell: true, unrestrictedMark: true})).toBe(true);
		expect(youTubeAllowed({kidsMode: true, shell: true, unrestrictedMark: true})).toBe(false);
	});
});

describe('hub failure line', () => {
	const {hubFailureInfo, noteHubFailure, noteHubRendered, resetHubFailuresForTest} = require('./tvHubRoot');
	const memory = () => {
		const data = {};
		return {getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = v; }, removeItem: (k) => { delete data[k]; }};
	};

	test('a failure shows this session, counts once, and two starts in a row keep the line', () => {
		const storage = memory();
		resetHubFailuresForTest();
		expect(hubFailureInfo(storage)).toBeNull();
		noteHubFailure(storage);
		noteHubFailure(storage);
		expect(hubFailureInfo(storage)).toEqual({thisSession: true, inRow: 1});
		resetHubFailuresForTest(); // the next cold start
		expect(hubFailureInfo(storage)).toBeNull();
		noteHubFailure(storage);
		resetHubFailuresForTest();
		expect(hubFailureInfo(storage)).toEqual({thisSession: false, inRow: 2});
		noteHubRendered(storage);
		expect(hubFailureInfo(storage)).toBeNull();
	});
});
