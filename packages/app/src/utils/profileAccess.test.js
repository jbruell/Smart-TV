import {channelStartAllowed, isAuthRejection, profileUnrestricted} from './profileAccess';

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

describe('profileUnrestricted', () => {
	const user = {Id: 'u1', Policy: {}};
	const free = {kidsMode: false, pinEnabled: false, user, blockedRatings: []};

	test('a profile with any restriction is not unrestricted', () => {
		expect(profileUnrestricted(free)).toBe(true);
		expect(profileUnrestricted({...free, kidsMode: true})).toBe(false);
		expect(profileUnrestricted({...free, pinEnabled: true})).toBe(false);
		expect(profileUnrestricted({...free, blockedRatings: ['R']})).toBe(false);
		expect(profileUnrestricted({...free, user: {Id: 'u1', Policy: {AccessSchedules: [{}]}}})).toBe(false);
		expect(profileUnrestricted({...free, user: {Id: 'u1', Policy: {MaxParentalRating: 12}}})).toBe(false);
		expect(profileUnrestricted({...free, user: {Id: 'u1', Policy: {MaxParentalRating: 0}}})).toBe(false);
		expect(profileUnrestricted({...free, user: {Id: 'u1', Policy: {BlockedTags: ['x']}}})).toBe(false);
		expect(profileUnrestricted({...free, user: null})).toBe(false);
	});
});
