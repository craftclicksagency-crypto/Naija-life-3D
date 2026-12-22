/**
 * The game's own songs: six original beats written note by note in tools/audio/theme/ and rendered there to small
 * files (nothing sampled, nothing to license). The first is the theme of the menu screens; all six play on the car radio.
 */
export interface GameSong { id: string; title: string; genre: 'afrobeats' | 'street-pop' | 'alte'; bpm: number; bars: number; file: string; streams: number }
const song = (slug: string, title: string, genre: GameSong['genre'], bpm: number, bars: number, streams: number): GameSong =>
  ({ id: 'seed_' + slug, title, genre, bpm, bars, file: `/audio/${slug.replaceAll('_', '-')}.aac`, streams });
export const GAME_SONGS: GameSong[] = [
  song('naija_life_theme', 'Naija Life', 'street-pop', 98, 32, 12_400),
  song('sunset_cruise', 'Sunset Cruise', 'street-pop', 92, 28, 12_200),
  song('neon_coast', 'Neon Coast', 'alte', 104, 32, 12_000),
  song('midnight_run', 'Midnight Run', 'street-pop', 140, 48, 11_800),
  song('palm_heat', 'Palm Heat', 'afrobeats', 98, 32, 11_600),
  song('big_score', 'Big Score', 'alte', 126, 40, 11_400),
];
export const THEME_SONG = GAME_SONGS[0];
export const gameSong = (id: string): GameSong | undefined => GAME_SONGS.find((s) => s.id === id);
/** Where the next round starts. Each file runs 2 s longer (the echo), so the new round starts over the tail. */
export const loopSeconds = (s: GameSong) => (s.bars * 4 * 60) / s.bpm;
