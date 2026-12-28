// Practice is intentionally unranked: it cannot alter scores, XP, badges or daily quests.
export type Practice = 'gentle' | 'standard' | 'challenge';
export const PRACTICE = {
  gentle: { label: 'Gentle', pace: .7, seconds: 30, swipe: .72, hint: 'Slower pace, longer hints' },
  standard: { label: 'Standard', pace: 1, seconds: 45, swipe: 1, hint: 'Normal pace, shorter round' },
  challenge: { label: 'Challenge', pace: 1.25, seconds: 45, swipe: 1.08, hint: 'Faster pace, shorter round' },
} as const;
export function practiceRules(p?: Practice) {
  return p ? PRACTICE[p] : null;
}
export function gameplaySeconds(elapsed: number, countdown = 3) {
  return Math.max(0, Math.round(elapsed - countdown));
}
export function canResume(present: boolean[], required: number, simulation: boolean, hidden: boolean) {
  return !hidden && (simulation || (present.length >= required && present.slice(0,required).every(Boolean)));
}
export function roundPoints(current: number, start: number, perPoint: number) {
  return Number.isFinite(current-start) && perPoint > 0 ? Math.max(0,Math.round((current-start)/perPoint)) : 0;
}
// Team classic shares a pool; versus players each own their three lives.
export function startLives(lives: number, n: number, team: boolean): number[] {
  return team ? [Math.max(0,lives*n-(lives?1:0))] : Array.from({length:n},()=>lives);
}
export function loseLife(lives: number[], seat: number, team: boolean): number[] {
  return lives.map((life,i)=>i===(team?0:seat)?Math.max(0,life-1):life);
}
export function eliminated(lives: number[], seat: number, team: boolean, enabled: boolean) {
  return enabled && (lives[team?0:seat]??0)<=0;
}
