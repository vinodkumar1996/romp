export type TrackingSettings = {
  facing: 'user' | 'environment'; resolution: 360 | 480 | 720 | 1080;
  fps: 24 | 30 | 60; model: 'lite' | 'full'; sensitivity: 'low' | 'normal' | 'high';
  smoothing: 'steady' | 'balanced' | 'quick'; dwell: 800 | 1500 | 2200;
  press: 'fist' | 'hold'; adaptive: boolean;
};
export const defaults: TrackingSettings = { facing: 'user', resolution: 720, fps: 30, model: 'full', sensitivity: 'normal', smoothing: 'balanced', dwell: 1500, press: 'fist', adaptive: true };
export function normalizeSettings(raw: unknown): TrackingSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const pick = <T>(key: string, choices: readonly T[], fallback: T): T => choices.includes(r[key] as T) ? r[key] as T : fallback;
  return { facing: pick('facing', ['user', 'environment'], defaults.facing), resolution: pick('resolution', [360,480,720,1080], defaults.resolution), fps: pick('fps', [24,30,60], defaults.fps), model: pick('model', ['lite','full'], defaults.model), sensitivity: pick('sensitivity', ['low','normal','high'], defaults.sensitivity), smoothing: pick('smoothing', ['steady','balanced','quick'], defaults.smoothing), dwell: pick('dwell', [800,1500,2200], defaults.dwell), press: pick('press', ['fist','hold'], defaults.press), adaptive: typeof r.adaptive === 'boolean' ? r.adaptive : defaults.adaptive };
}
export function loadSettings(): TrackingSettings {
  try { const raw = localStorage.getItem('romp.tracking.v2'); return normalizeSettings(raw ? JSON.parse(raw) : { model: localStorage.getItem('romp.model'), press: localStorage.getItem('romp.press') }); } catch { return {...defaults}; }
}
export const settings = loadSettings();
export function saveSettings(next: TrackingSettings) {
  Object.assign(settings, normalizeSettings(next));
  try { localStorage.setItem('romp.tracking.v2', JSON.stringify(settings)); return true; } catch { return false; }
}
export function cameraConstraints(s: TrackingSettings): MediaTrackConstraints {
  return { facingMode: { ideal: s.facing }, width: { ideal: Math.round(s.resolution * 16 / 9) }, height: { ideal: s.resolution }, frameRate: { ideal: s.fps } };
}
export const gain = (s: TrackingSettings['sensitivity']) => s === 'high' ? 1.25 : s === 'low' ? 0.8 : 1;
export function percentile(values: number[], p: number): number {
  const sorted = values.filter(Number.isFinite).sort((a,b) => a-b);
  return sorted.length ? sorted[Math.min(sorted.length-1, Math.max(0, Math.ceil(p * sorted.length)-1))] : 0;
}
export type CalibrationSample = { t: number; x: number; y: number; sw: number; hands: [number, number][] };
export function neutralFrom(samples: CalibrationSample[]) {
  if (samples.length < 8 || samples.at(-1)!.t-samples[0].t < 1200) return null;
  const x = percentile(samples.map(s=>s.x), .5), y = percentile(samples.map(s=>s.y), .5), sw = percentile(samples.map(s=>s.sw), .5);
  if (!(sw > .015) || percentile(samples.map(s=>Math.hypot(s.x-x,s.y-y)/sw), .9) > .2) return null;
  return { x, y };
}
export function reachFrom(samples: CalibrationSample[]) {
  if (samples.length < 12 || samples.at(-1)!.t-samples[0].t < 2000) return null;
  const h = samples.flatMap(s=>s.hands);
  if (h.length < 20) return null;
  const x = percentile(h.map(p=>Math.abs(p[0])), .95), y = percentile(h.map(p=>Math.abs(p[1]-.2)), .95);
  if (x < .8 || y < .75 || Math.max(...h.map(p=>p[0])) < .55 || Math.min(...h.map(p=>p[0])) > -.55 || Math.max(...h.map(p=>p[1])) < .6) return null;
  return { x: Math.min(2.5,x), y: Math.min(2.5,y) };
}
export function slowStreak(previous: number, fps: number, hidden: boolean, elapsed: number) {
  return hidden || elapsed < 8000 || fps >= 17 || fps <= 0 ? 0 : previous + 1;
}
