// The one place that knows the address the game is normally played at (the Backroom Run link, over ZeroTier).
// Savings live in localStorage, which is kept per address, so the title screen warns when you are somewhere else.
export const CANONICAL_HOST = '10.11.137.18';
export const CANONICAL_PORT = 4790;
export const CANONICAL = `http://${CANONICAL_HOST}:${CANONICAL_PORT}`;

// The game's name, in one place. Shown on the title screen, the shop sign, the paper map and the server log.
// Renaming the game means changing GAME_NAME here. The repo and package name are separate and do not change.
export const GAME_NAME = 'American Pie';
export const GAME_NAME_UPPER = GAME_NAME.toUpperCase();
