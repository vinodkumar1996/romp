import { normalizeFitness, type FitnessData } from './fitness.ts';
// Profiles, sessions, activity points, streaks — localStorage on the tablet, nothing leaves it.
// stage/stars/xp arrived with the progression layer; sessions saved before it simply lack them.
// `variant` tells rounds of one game apart when their scores cannot be compared: a mode ('classic'), a team round ('team'), or both ('classic+team').
export type Session = { t: number; game: string; who: string; score: number; points: number; stage?: number; stars?: number; xp?: number; variant?: string; seconds?: number; notes?: string[] };
export type Db = { profiles: string[]; sessions: Session[]; fitness?:FitnessData };

const KEY = 'romp.v1';
export const DAY_GOAL = 50;
export const defaults = (): Db => ({ profiles: ['Player 1', 'Player 2', 'Guest'], sessions: [] });
export const storageKey = (simulation = false) => simulation ? KEY + '.sim' : KEY;
export function parseDb(raw: string | null): Db {
  if (!raw) return defaults();
  const data = JSON.parse(raw);
  if (!data || !Array.isArray(data.profiles) || !Array.isArray(data.sessions) ||
      !data.profiles.length || data.profiles.some((x: unknown) => typeof x !== 'string' || !x.trim()) ||
      new Set(data.profiles).size !== data.profiles.length) throw new Error('Invalid saved profiles');
  const sessions: Session[] = data.sessions.filter((s: Session) => s && typeof s.game === 'string' && typeof s.who === 'string' &&
    [s.t, s.score, s.points].every(Number.isFinite) && s.points >= 0 &&
    (s.stage === undefined || Number.isInteger(s.stage) && s.stage >= 1 && s.stage <= 5) &&
    (s.stars === undefined || Number.isInteger(s.stars) && s.stars >= 0 && s.stars <= 3) &&
    (s.xp === undefined || Number.isFinite(s.xp) && s.xp >= 0) &&
    (s.variant === undefined || typeof s.variant === 'string'));
  for (const s of sessions) {
    if (!Number.isFinite(s.seconds) || s.seconds! < 0 || s.seconds! > 86400) delete s.seconds;
    if (!Array.isArray(s.notes) || s.notes.some(v=>typeof v!=='string')) delete s.notes;
    else s.notes = s.notes.slice(0,8).map(v=>v.slice(0,120));
  }
  return { profiles: data.profiles, sessions, ...(data.fitness!==undefined?{fitness:normalizeFitness(data.fitness,data.profiles)}:{}) };
}
export const storageStatus = { warning: '' };
const unsafeToOverwrite = new Set<string>();
const lastRead = new Map<string,string|null>();
export function load(simulation = false): Db {
  const key = storageKey(simulation);
  let raw: string | null = null;
  try {
    raw=localStorage.getItem(key);lastRead.set(key,raw);storageStatus.warning='';
    const db=parseDb(raw);
    if(raw&&JSON.parse(raw).sessions.length!==db.sessions.length){
      try{if(localStorage.getItem(key+'.recovery')===null)localStorage.setItem(key+'.recovery',raw);storageStatus.warning='Some invalid sessions were skipped. A recovery copy was retained.';}
      catch{unsafeToOverwrite.add(key);storageStatus.warning='Invalid sessions could not be backed up. Original saved data is protected.';}
    }
    return db;
  }
  catch {
    if(raw===null)lastRead.delete(key);
    storageStatus.warning = 'Saved data could not be read. Progress may not persist.';
    if (raw !== null) try {
      if (localStorage.getItem(key + '.recovery') === null) localStorage.setItem(key + '.recovery', raw);
      storageStatus.warning = 'Saved data was invalid. A recovery copy was retained.';
    } catch { unsafeToOverwrite.add(key); }
    return defaults();
  }
}
export function save(db: Db, simulation = false): boolean {
  const key = storageKey(simulation);
  if (unsafeToOverwrite.has(key)) { storageStatus.warning = 'The original save could not be backed up. Keeping it unchanged; new progress is in memory only.'; return false; }
  try {
    if(lastRead.has(key)&&lastRead.get(key)!==localStorage.getItem(key)){storageStatus.warning='Data changed in another tab. New progress is in memory only; download a backup before reloading.';return false;}
    const raw=JSON.stringify(db);localStorage.setItem(key,raw);lastRead.set(key,raw);storageStatus.warning='';return true;
  }
  catch { storageStatus.warning = 'Progress is in memory only: storage is unavailable or full.'; return false; }
}

// Managed replacements are fail-closed: retain the previous saved bytes and reject stale tabs.
export function replaceDb(next:Db,previous:Db,simulation=false):boolean {
  const key=storageKey(simulation);
  try {
    const raw=localStorage.getItem(key);
    if(!lastRead.has(key)||lastRead.get(key)!==raw)throw Error('Data changed in another tab. Reload before replacing it.');
    const snapshot=raw??JSON.stringify(previous);
    localStorage.setItem(key+'.previous',snapshot);
    const value=JSON.stringify(next);
    localStorage.setItem(key,value);
    lastRead.set(key,value);unsafeToOverwrite.delete(key);storageStatus.warning='';
    return true;
  } catch(e) {
    storageStatus.warning='Data was not replaced. '+(e instanceof Error?e.message:'Storage unavailable. Download a backup and retry.');
    return false;
  }
}
export function savedCopy(simulation:boolean,kind:'previous'|'recovery'):string|null {
  try{return localStorage.getItem(storageKey(simulation)+'.'+kind);}catch{return null;}
}

const day = (t: number) => new Date(t).toLocaleDateString('en-CA'); // local YYYY-MM-DD

export function summary(sessions: Session[], who: string, now = Date.now()) {
  const mine = sessions.filter((s) => s.who === who && !s.game.startsWith('bonus:')); // bonus rows carry XP only
  const byDay = new Map<string, number>();
  for (const s of mine) byDay.set(day(s.t), (byDay.get(day(s.t)) ?? 0) + s.points);
  const best: Record<string, number> = Object.create(null);
  for (const s of mine) if (!s.variant) best[s.game] = Math.max(best[s.game] ?? 0, s.score); // the standard solo/versus round only

  // Consecutive goal-days ending today — or yesterday, so the streak survives until tonight.
  const hit = (d: Date) => (byDay.get(day(+d)) ?? 0) >= DAY_GOAL;
  const d = new Date(now);
  if (!hit(d)) d.setDate(d.getDate() - 1);
  let streak = 0;
  for (; hit(d); d.setDate(d.getDate() - 1)) streak++;

  const week = mine.reduce((sum, x) => sum + (now - x.t < 7 * 864e5 ? x.points : 0), 0); // rolling, not calendar
  return { today: byDay.get(day(now)) ?? 0, week, total: mine.reduce((a, s) => a + s.points, 0), streak, best };
}


export function sessionHistory(sessions: Session[], who: string, game = '') {
  return sessions.filter(s=>s.who===who && !s.game.startsWith('bonus:') && (!game || s.game===game)).sort((a,b)=>b.t-a.t);
}
export function sessionTotals(sessions: Session[]) {
  return { rounds:sessions.length, counted:sessions.filter(s=>s.seconds!==undefined).length, seconds:sessions.reduce((n,s)=>n+(s.seconds??0),0), points:sessions.reduce((n,s)=>n+s.points,0) };
}
