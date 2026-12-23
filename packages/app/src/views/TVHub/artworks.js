// Paintings bundled with the app, original SVG landscapes with no filters, so the public gallery
// never shows a server image. `x` is the horizontal focal point, in percent, of the near-square
// crop the menu card shows.

import duskHills from './art/dusk-hills.svg';
import morningCoast from './art/morning-coast.svg';
import cypressFields from './art/cypress-fields.svg';
import winterLake from './art/winter-lake.svg';
import moonLake from './art/moon-lake.svg';

export const ARTWORKS = [
	{id: 'dusk-hills', src: duskHills, x: 50},
	{id: 'cypress-fields', src: cypressFields, x: 46},
	{id: 'morning-coast', src: morningCoast, x: 56},
	{id: 'winter-lake', src: winterLake, x: 50},
	{id: 'moon-lake', src: moonLake, x: 50}
];

// A different painting each day, the same one all day.
export const artworkOfDay = (date = new Date()) => Math.floor(date.getTime() / 86400000) % ARTWORKS.length;
