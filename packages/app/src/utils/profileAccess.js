// The sign-in, channel and profile checks of the full app and the fast pages.

// A refusal of the stored sign-in, as opposed to a server that could not be reached.
export const isAuthRejection = (err) => {
	const status = err?.status || err?.response?.status;
	return status === 401 || status === 403;
};

// Every start of a TV channel passes here. Hiding a row is presentation, this is the protection.
export const channelStartAllowed = ({kidsMode, gateActive}) => !kidsMode && !gateActive;

// Free of every restriction of the account, the app and this TV.
export const profileUnrestricted = ({kidsMode, pinEnabled, user, blockedRatings}) => Boolean(
	!kidsMode && !pinEnabled && user?.Id &&
	!(user.Policy?.AccessSchedules?.length) &&
	user.Policy?.MaxParentalRating == null &&
	!(user.Policy?.BlockedTags?.length) &&
	!(blockedRatings?.length)
);
