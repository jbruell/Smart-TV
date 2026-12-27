// The full app sets the Plex client, so the fast start file does not carry it.
let client = null;

export const setPlexClient = (plexClient) => {
	client = plexClient;
};

export const createPlexApi = (options) => client.createPlexApi(options);
export const withEveryMethod = (plexApi, methodNames) => client.withEveryMethod(plexApi, methodNames);
