// The full app sets the Plex and Silo clients, so the fast start file does not carry them.
let client = null;

export const setPlexClient = (plexClient) => {
	client = plexClient;
};

export const createPlexApi = (options) => client.createPlexApi(options);
export const withEveryMethod = (plexApi, methodNames) => client.withEveryMethod(plexApi, methodNames);
export const createSiloApi = (options) => client.createSiloApi(options);
export const withEverySiloMethod = (siloApi, methodNames) => client.withEverySiloMethod(siloApi, methodNames);
