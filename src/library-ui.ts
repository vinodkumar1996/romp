import { isGameId, type GameId } from './game-catalog.ts';
export const CATEGORIES = ['All', 'Reach & timing', 'Balance & movement', 'Memory', 'Favorites'] as const;
export type Category = typeof CATEGORIES[number];
export const GAME_CATEGORY: Record<GameId, Exclude<Category,'All'|'Favorites'>> = {
  run:'Balance & movement', slice:'Reach & timing', beacon:'Reach & timing', pulsepads:'Reach & timing',
  levelline:'Balance & movement', echo:'Memory', orbitbeat:'Reach & timing', signal:'Reach & timing',
  twintrace:'Reach & timing', motionmix:'Balance & movement',
};
export const favoriteKey = (simulation: boolean) => 'romp.favorites.v1' + (simulation ? '.sim' : '');
export function parseFavorites(raw: string | null): GameId[] {
  try { const value: unknown = JSON.parse(raw ?? '[]'); return Array.isArray(value) ? [...new Set(value.filter(isGameId))] : []; }
  catch { return []; }
}
export function filterLibrary<T extends {id:GameId; name:string; blurb:string; maxPlayers:number}>(games: readonly T[], n:number, query:string, category:Category, favorites:readonly GameId[]): T[] {
  const words=query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return games.filter(g=>g.maxPlayers>=n && (category==='All'||(category==='Favorites'?favorites.includes(g.id):GAME_CATEGORY[g.id]===category))
    && words.every(w=>[g.name,g.blurb,GAME_CATEGORY[g.id]].join(' ').toLowerCase().includes(w)));
}
// A real camera user can choose dwell or fall back when the hand model is blind.
// In mouse simulation, clicks stay explicit even when the pointer is stationary.
export const menuDwell = (simulation:boolean,fistMode:boolean,sees:boolean,blindFor:number,blindAfter:number) =>
  !simulation && (!fistMode || (!sees && blindFor>blindAfter));
