// Shell: start → home → briefing (stage, goals) → play → results (stars, XP, badges) → stats / badges.
// Driven by hand, touch or keyboard. A tap or click during a game pauses it and offers the way home.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createRoot } from 'react-dom/client';
import { TrainingHub } from './advanced-ui.tsx';
import { DURATIONS, accuracy, isMotion, metricsFromNotes, practiceOptions as normalizePracticeOptions, type PracticeOptions } from './advanced.ts';
import { PRACTICE, canResume, roundPoints, type Practice } from './gameplay.ts';
import { CATEGORIES, GAME_CATEGORY, favoriteKey, filterLibrary, parseFavorites, menuDwell, type Category } from './library-ui.ts';
import { MOTION_GAMES, type GameId } from './game-catalog.ts';
import { motionGame } from './motion-stage.tsx';
import { FitnessDashboard, RoutineStep } from './fitness-ui.tsx';
import { DataManager, PerformanceReport } from './data-ui.tsx';
import { renameProfile } from './data-tools.ts';
import { normalizeFitness, prefsFor, isGame, stepSeconds, newStep, type WorkoutStep, type FitnessPrefs, type FitnessLog } from './fitness.ts';
import { DeviceSetup } from './device-ui.tsx';
import { cameraError } from './device.ts';
import { TrackingControls } from './tracking-ui.tsx';
import { settings } from './tracking-settings.ts';
import { isAir, isLow, feed, grip, perf, players, setPlayers, sim, startPose, stopPose, trackerStatus, track, tuning } from './pose.ts';
import { DAY_GOAL, load, save, replaceDb, storageStatus, summary, sessionHistory, sessionTotals, type Session } from './stats.ts';
import { BADGES, CHALLENGE_XP, STAGES, badgesOf, bestScore, bestStars, dailyChallenges, levelOf, sessionXp, starGoals, starsFor, totalStars, unlockedStage, variantOf, xpOf } from './meta.ts';
import { loadAudio } from './audio.ts';
import { PLAYER_COLORS, Shell, audio, effects, jingle, play, say, sfx, type Playable } from './stage.tsx';
// Legacy 3D titles remain loaded on demand; the original motion library uses lightweight 2D stages.
const Slice = play(() => import('./games/slice.ts')), Run = play(() => import('./games/run.ts'));

type GameMode = { id: string; name: string; blurb: string }; // id '' is the standard mode
// `team`: the game knows how to be played by two as one team (a shared score); otherwise two players are always rivals.
type Game = { id: GameId; name: string; icon: string; tone: [string, string]; blurb: string; how: string; maxPlayers: 1 | 2; Play: Playable; modes?: GameMode[]; team?: boolean; crew?: boolean }; // crew: two players are ALWAYS one team (there is no versus)
// The library. A new game = one component + one row here (+ its star goals in meta.ts). maxPlayers 2 only for
// compact-footprint games (PLAN §3); a wide game is still playable by two through "Take turns".
const GAMES: Game[] = [
  { id: 'run', name: 'Run', icon: '🏃', tone: ['#ff8a3d', '#ff3d6e'], blurb: 'Endless runner. Lean, jump, duck.', how: 'Lean left or right to change lane. Jump the barrels and duck the beams. Never run into a crate stack. Grab coins and power-ups in the lanes.', maxPlayers: 2, Play: Run },
  { id: 'slice', name: 'Slice', icon: '🍉', tone: ['#3ddc84', '#0e9aa7'], blurb: 'Cut the fruit, dodge the bombs.', how: 'Swipe fast through the fruit. One swing through three or more pays extra, and so does a really hard cut. Glowing bananas are power-ups. Never touch a bomb.', maxPlayers: 2, Play: Slice, team: true,
    modes: [{ id: '', name: 'Arcade', blurb: '60 seconds, power-ups, bombs cost points' }, { id: 'classic', name: 'Classic', blurb: 'Three lives. Drop a fruit or hit a bomb and lose one' }, { id: 'zen', name: 'Zen', blurb: '90 calm seconds, no bombs. A good cool-down' }] },
  ...MOTION_GAMES.map(g=>({...g,tone:[...g.tone] as [string,string],maxPlayers:2 as const,Play:motionGame(g.id)})),
];
const NAMES = Object.fromEntries(GAMES.map((g) => [g.id, g.name]));
const BADGE_ICON: Record<string, string> = { 'motion-eight':'🧭','cue-precision':'🎯','cue-streak':'⚡',rounds50:'🏅', first: '👟', explorer: '🧭', century: '💯', double: '🔥', streak3: '📅', streak7: '🗓️', streak30: '⚡', stars10: '⭐', stars20: '🌟', stars30: '🌌', flawless: '💎', summit: '🏔️', five: '🖐️', level5: '💪', level10: '🏅', early: '🌅', runner: '🏁' };

const MODES = { solo: 'Solo', together: 'Together', turns: 'Take turns' } as const;
type Mode = keyof typeof MODES;
type Reward = { stars: number; xp: number; newBest: boolean; levelUp: number; badges: string[]; challenges: string[] };
type Round = { game: Game; stage: number; mode: string; turn: number; scores: number[]; points: number[]; rewards: Reward[]; notes: string[][]; seconds: number[]; practice?: Practice; practiceOptions?:PracticeOptions };
type Screen = { at: 'start' | 'home' | 'stats' | 'badges' | 'tracking' | 'fitness' | 'workout' | 'data' | 'training' | 'setup' } | { at: 'brief'; game: Game; stage: number; mode: string; practice?: Practice; practiceOptions?:PracticeOptions } | ({ at: 'play' | 'next' | 'results' } & Round);

const vars = (v: Record<string, string | number>) => v as CSSProperties; // CSS custom properties for inline style
const toneOf = (g: Game) => vars({ '--a': g.tone[0], '--b': g.tone[1] });
const Stars = ({ n, of = 3 }: { n: number; of?: number }) => <span className="stars">{'★'.repeat(n)}<i>{'★'.repeat(of - n)}</i></span>;
const Logo = ({ huge = false }) => <span className={huge ? 'logo huge' : 'logo'}>{[...'ROMP'].map((ch, i) => <span key={i} style={vars({ '--i': i })}>{ch}</span>)}</span>;

// Drifting neon blobs and rising shapes behind every menu. Fixed random layout, pure CSS motion.
const BITS = Array.from({ length: 14 }, (_, i) => vars({
  '--x': `${(i * 37) % 100}%`, '--s': `${1.2 + ((i * 7) % 5) * 0.5}rem`, '--r': i % 3 ? '0.4rem' : '50%', '--d': `${14 + (i % 5) * 4}s`, '--w': `${-i * 2.3}s`,
  '--c': ['var(--pink)', 'var(--cyan)', 'var(--yellow)', 'var(--lime)'][i % 4],
}));
const Backdrop = ({ ingame }: { ingame: boolean }) => (
  <div aria-hidden="true" className={ingame ? 'backdrop ingame' : 'backdrop'}>
    <div className="blob a" /><div className="blob b" /><div className="blob c" />
    {!ingame && BITS.map((style, i) => <div key={i} className="bit" style={style} />)}
  </div>
);

// Avatar whose ring is the XP bar: it fills toward the next level.
function Player({ sessions, who, tone }: { sessions: Session[]; who: string; tone: string }) {
  const lv = levelOf(xpOf(sessions, who)), s = summary(sessions, who);
  return (
    <span className="player">
      <span className="avatar" style={vars({ '--pct': (100 * lv.into) / lv.span, '--tone': tone })}>{who[0]?.toUpperCase()}<small>Lv {lv.level}</small></span>
      <span className="who">
        <b>{who}</b>
        <span className="dim num">{lv.title} · {lv.span - lv.into} XP to level {lv.level + 1}</span>
        <span className="dim num"><span className="flame">🔥 {s.streak}</span> day streak · {s.today} / {DAY_GOAL} today</span>
      </span>
    </span>
  );
}

// What the tracker actually sees: shoulders, hips and both palms drawn over the live picture, each palm with a
// short trail — hold a hand still and the size of the scribble IS the tracking noise.
function TrackingView() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    grip.want = true; // this screen shows what the hand model reads, so it has to be running here too
    const trails: number[][][] = [[], [], [], []];
    let lastDraw=0;
    let raf = requestAnimationFrame(function draw(now) {
      raf = requestAnimationFrame(draw);
      if(document.hidden||now-lastDraw<33)return;
      lastDraw=now;
      const c = canvas.current!, video = document.querySelector('video')!, g = c.getContext('2d')!;
      if(c.width!==innerWidth||c.height!==innerHeight){c.width=innerWidth;c.height=innerHeight;}else g.clearRect(0,0,c.width,c.height);
      // The picture is shown with object-fit: cover, so frame coordinates map through the same crop.
      const k = Math.max(c.width / (video.videoWidth || 1), c.height / (video.videoHeight || 1));
      const at = ([x, y]: number[]) => [(x - 0.5) * video.videoWidth * k + c.width / 2, (y - 0.5) * video.videoHeight * k + c.height / 2];
      const h = players[0].hands; grip.hand = h[0].seen && (!h[1].seen || h[0].y > h[1].y) ? 0 : 1; // watch the higher hand, like the cursor does
      players.forEach((pl, i) => {
        if (!pl.present || !pl.body.length) return void (trails[i * 2].length = trails[i * 2 + 1].length = 0);
        const [ls, rs, lh, rh, lp, rp] = [pl.body[11], pl.body[12], pl.body[23], pl.body[24], ...pl.palms].map(at);
        g.strokeStyle = g.fillStyle = PLAYER_COLORS[i]; g.lineWidth = 5; g.lineJoin = 'round';
        g.beginPath(); g.moveTo(ls[0], ls[1]); g.lineTo(rs[0], rs[1]); g.lineTo(rh[0], rh[1]); g.lineTo(lh[0], lh[1]); g.closePath(); g.stroke();
        [lp, rp].forEach((palm, h) => {
          const trail = trails[i * 2 + h];
          if (!pl.hands[h].seen) return void (trail.length = 0);
          trail.push(palm); if (trail.length > 45) trail.shift();
          g.lineWidth = 3; g.strokeStyle = '#ffe14d'; g.beginPath(); trail.forEach(([x, y], n) => (n ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
          g.fillStyle = '#ffe14d'; g.beginPath(); g.arc(palm[0], palm[1], 14, 0, 7); g.fill();
        });
      });
    });
    return () => { cancelAnimationFrame(raf); grip.want = false; };
  }, []);
  return <canvas ref={canvas} style={{ position: 'fixed', inset: 0, pointerEvents: 'none' }} />;
}

function CountUp({ to }: { to: number }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    const t0 = performance.now();
    let raf = requestAnimationFrame(function step(now) {
      const k = Math.min(1, (now - t0) / 900);
      setV(Math.round(to * (1 - (1 - k) ** 3)));
      if (k < 1) raf = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(raf);
  }, [to]);
  return <>{v}</>;
}

function Confetti() {
  const bits = useMemo(() => Array.from({ length: 80 }, (_, i) => vars({
    '--x': `${Math.random() * 100}%`, '--d': `${2.2 + Math.random() * 2}s`, '--w': `${Math.random() * 1.2}s`, '--sway': `${(Math.random() - 0.5) * 30}vw`, '--spin': `${(Math.random() - 0.5) * 1800}deg`,
    '--c': ['var(--pink)', 'var(--cyan)', 'var(--yellow)', 'var(--lime)', 'var(--orange)', 'var(--violet)'][i % 6],
  })), []);
  return <div className="confetti">{bits.map((style, i) => <i key={i} style={style} />)}</div>;
}

// The pointer is P1's higher hand. You press by CLOSING YOUR FIST over a button (pose.ts `grip`: a hand model looks at
// the palm, in menus only). If the hand model cannot see a hand — too far, too dark — for a few seconds, holding still
// over a button presses it instead, so nobody is ever stuck. It stays calm three ways: it glides, it only switches
// hands when the other is clearly higher, and once on a button it sticks until it leaves by a margin — closing a fist
// shifts the palm a little, and that must not slide you off the button you were aiming at.
const STICKY = 40, BLIND_AFTER = 4000;
const pressMode = () => settings.press;
function HandCursor() {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const fistMode = pressMode() === 'fist';
    let raf = 0, target: HTMLButtonElement | null = null, since = 0, last = 0, which = 1, x = NaN, y = NaN, shownAt = 0;
    // Pressing with a fist, done properly:
    //  · Closing the hand MOVES it — the palm point is built from the wrist and knuckles, and knuckles travel as fingers
    //    curl — so the pointer used to lurch just before the press, sometimes onto the neighbouring button. The pointer
    //    therefore remembers where it has been, and the moment the fingers start to curl it is held where it was a
    //    fifth of a second earlier — before the hand began to close. The press lands there too.
    //  · One fist is one press. The pointer must see an OPEN hand for a moment before a fist can press again (`armed`),
    //    so a fist that is still closed when the next screen appears, or that the hand model loses and finds again,
    //    cannot press whatever happens to be underneath.
    const trail: { t: number; x: number; y: number; target: HTMLButtonElement | null }[] = [];
    let armed = false, openSince = 0, holdUntil = 0, pin = { x: 0, y: 0, target: null as HTMLButtonElement | null }, curlWas = 9, readAt = 0;
    grip.want = fistMode;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000), hands = players[0].hands;
      last = now;
      const other = 1 - which;
      if (hands[other].seen && (!hands[which].seen || hands[other].y > hands[which].y + 0.3)) which = other;
      grip.hand = which;
      const hand = hands[which], on = players[0].present && hand.seen;
      el.current!.style.display = on ? '' : 'none';
      if (!on) return void ((x = NaN), (shownAt = 0));
      shownAt ||= now;
      const at = hand, tx = ((at.x + 1) / 2) * innerWidth, ty = ((1 - at.y) / 2) * innerHeight;
      // Gentle when it is nearly there (a hand held over a button must not shiver), quick when there is ground to cover.
      const k = Number.isNaN(x) ? 1 : 1 - Math.exp(-dt * (7 + 26 * Math.min(1, Math.hypot(tx - x, ty - y) / (innerHeight * 0.14))));
      x = (Number.isNaN(x) ? tx : x) + (tx - (Number.isNaN(x) ? tx : x)) * k;
      y = (Number.isNaN(y) ? ty : y) + (ty - (Number.isNaN(y) ? ty : y)) * k;
      // A new reading from the hand model: are the fingers starting to curl? (a sharp drop, or already past "open")
      if (fistMode && grip.seenAt !== readAt) {
        readAt = grip.seenAt;
        if ((curlWas - grip.curl > 0.22 || grip.curl < tuning.openAt) && now > holdUntil) { pin = trail.find((q) => now - q.t <= 200) ?? { x, y, target }; holdUntil = now + 420; }
        curlWas = grip.curl;
      }
      const holding = now < holdUntil || (fistMode && grip.closed && performance.now() - grip.seenAt < BLIND_AFTER);
      if (holding) { x = pin.x; y = pin.y; } // stay put while the hand closes, and for as long as it is a fist
      else { trail.push({ t: now, x, y, target }); while (trail.length && now - trail[0].t > 450) trail.shift(); }
      el.current!.style.transform = `translate(${x}px, ${y}px)`;

      const r = target?.isConnected && !target.disabled ? target.getBoundingClientRect() : null;
      const held = r && x > r.left - STICKY && x < r.right + STICKY && y > r.top - STICKY && y < r.bottom + STICKY;
      const hit=document.elementFromPoint(x,y);
      const over = hit?.closest('[data-touch-only],input,select') ? null : held ? target : (hit?.closest('button:not(:disabled):not([data-touch-only])') as HTMLButtonElement | null);
      if (over !== target) {
        target?.classList.remove('hot');
        over?.classList.add('hot');
        if (over) sfx('tick', { vol: 0.35 });
        target = over;
        since = now;
      }
      // Fist: press on the moment the hand closes. A fist that was already closed when it arrived does not count.
      const sees = fistMode && performance.now() - grip.seenAt < BLIND_AFTER, closed = sees && grip.closed;
      el.current!.classList.toggle('closed', closed);
      el.current!.classList.toggle('fist', sees);
      if (sees && !grip.closed) { openSince ||= now; if (now - openSince > 180) armed = true; } else openSince = 0;
      if (closed && armed) {
        armed = false;
        const aim = pin.target?.isConnected && now < holdUntil + 400 ? pin.target : target; // where the pointer was before the hand began to close
        if (aim && !aim.disabled) aim.click();
      }
      // Dwell: only in "hold" mode, or while the hand model is blind (and then only after giving it time to find the hand).
      const dwell = menuDwell(sim,fistMode,sees,now-shownAt,BLIND_AFTER); // a simulation mouse must not click by idling
      const p = dwell && target ? Math.min(1, Math.max(0, (now - since) / settings.dwell)) : 0;
      el.current!.style.setProperty('--p', String(p));
      if (p === 1) { target!.click(); since = now + settings.dwell; } // pause before it can re-fire
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); target?.classList.remove('hot'); grip.want = false; };
  }, []);
  return <div aria-hidden="true" className="cursor" ref={el} />;
}

// Where the camera sees you, without showing the camera: a little frame with a stick figure per player, drawn from
// the tracked joints, plus a word of guidance when the framing is off. Big in the menus, tiny in a corner in play.
const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28]];
function Presence({ small }: { small: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null), note = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let lastDraw=0;
    let raf = requestAnimationFrame(function draw(now) {
      raf = requestAnimationFrame(draw);
      if(document.hidden||now-lastDraw<50)return;
      lastDraw=now;
      const c=canvas.current!,g=c.getContext('2d')!,W=c.clientWidth*2,H=c.clientHeight*2;
      if(c.width!==W||c.height!==H){c.width=W;c.height=H;}else g.clearRect(0,0,W,H);
      let say = sim ? '' : 'Step into view';
      players.forEach((pl, i) => {
        if (!pl.present || !pl.body.length) return;
        const b = pl.body, seen = (k: number) => b[k][2] > 0.5;
        // A glowing mannequin rather than a wire skeleton: a filled torso, round limbs that taper, a head, all lit in the player's colour.
        const tone = PLAYER_COLORS[i], unit = Math.hypot((b[11][0] - b[12][0]) * W, (b[11][1] - b[12][1]) * H) || H * 0.1, at = (k: number) => [b[k][0] * W, b[k][1] * H] as const;
        g.lineCap = g.lineJoin = 'round'; g.shadowColor = tone; g.shadowBlur = unit * 0.5; g.strokeStyle = g.fillStyle = tone;
        if ([11, 12, 23, 24].every(seen)) { g.beginPath(); g.moveTo(...at(11)); g.lineTo(...at(12)); g.lineTo(...at(24)); g.lineTo(...at(23)); g.closePath(); g.lineWidth = unit * 0.34; g.stroke(); g.fill(); }
        for (const [a, z] of BONES) if (seen(a) && seen(z) && !(a === 11 && z === 12) && !(a === 23 && z === 24)) { g.lineWidth = unit * (a >= 23 ? 0.36 : 0.28) * (z >= 25 || z === 15 || z === 16 ? 0.8 : 1); g.beginPath(); g.moveTo(...at(a)); g.lineTo(...at(z)); g.stroke(); }
        g.beginPath(); g.arc(b[0][0] * W, b[0][1] * H - unit * 0.05, unit * 0.42, 0, 7); g.fill();
        g.shadowBlur = 0; g.fillStyle = '#ffffff';
        for (const k of [15, 16, 27, 28]) if (seen(k)) { g.beginPath(); g.arc(...at(k), unit * 0.17, 0, 7); g.fill(); } // hands and feet: what the games read
        if (i) return;
        const width = Math.hypot(b[11][0] - b[12][0], b[11][1] - b[12][1]), mid = (b[11][0] + b[12][0]) / 2;
        say = !seen(27) && !seen(28) ? 'Step back — I cannot see your feet' : b[0][1] < 0.04 ? 'Step back — your head is cut off' : width < 0.05 ? 'Come a little closer'
          : mid < 0.2 ? 'Move right' : mid > 0.8 ? 'Move left' : '';
      });
      if (note.current && note.current.textContent !== say) note.current.textContent = say;
    });
    return () => cancelAnimationFrame(raf);
  }, []);
  return <div className={small ? 'presence small' : 'presence'}><canvas ref={canvas} /><span ref={note} /></div>;
}

function Fps() {
  const [, tick] = useState(0);
  useEffect(() => { const id = setInterval(() => tick((v) => v + 1), 1000); return () => clearInterval(id); }, []);
  return <>tracker {perf.delegate} · {perf.fps.toFixed(0)} fps · {track.lag.toFixed(0)} ms</>;
}
function App() {
  const video = useRef<HTMLVideoElement>(null);
  const libraryView=useRef<HTMLDivElement>(null);
  const [dataFromStart,setDataFromStart]=useState(false);
  const [trackingFromStart,setTrackingFromStart] = useState(false);
  const [trackingFromSetup,setTrackingFromSetup]=useState(false);
  const [screen, setScreen] = useState<Screen>({ at: 'start' });
  const [error, setError] = useState('');
  const [db, setDb] = useState(() => load(sim));
  const [storageWarning, setStorageWarning] = useState(storageStatus.warning);
  const [query,setQuery]=useState('');
  const [category,setCategory]=useState<Category>('All');
  const [favorites,setFavorites]=useState<GameId[]>(()=>{try{return parseFavorites(localStorage.getItem(favoriteKey(sim)));}catch{return [];}});
  const [fullscreen,setFullscreen]=useState(!!document.fullscreenElement);
  const [fsNotice,setFsNotice]=useState('');
  const [online,setOnline]=useState(navigator.onLine);
  const [offlineReady,setOfflineReady]=useState(!!navigator.serviceWorker?.controller);
  useEffect(()=>{
    const fs=()=>setFullscreen(!!document.fullscreenElement);
    const net=()=>setOnline(navigator.onLine);
    const sw=()=>setOfflineReady(!!navigator.serviceWorker?.controller);
    document.addEventListener('fullscreenchange',fs);window.addEventListener('online',net);window.addEventListener('offline',net);
    navigator.serviceWorker?.addEventListener('controllerchange',sw);
    return()=>{document.removeEventListener('fullscreenchange',fs);window.removeEventListener('online',net);window.removeEventListener('offline',net);navigator.serviceWorker?.removeEventListener('controllerchange',sw);};
  },[]);
  const toggleFullscreen=async()=>{
    setFsNotice('');
    try { if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen(); }
    catch { setFsNotice('Fullscreen needs a direct touch or click on a supported browser.'); }
  };
  const toggleFavorite=(id:GameId)=>{
    const next=favorites.includes(id)?favorites.filter(g=>g!==id):[...favorites,id];
    setFavorites(next);
    try { localStorage.setItem(favoriteKey(sim),JSON.stringify(next)); }catch{setFsNotice('Favorites could not be saved on this device.');}
  };
  const [starting, setStarting] = useState(false), startingRef = useRef(false);
  const [pauseReason, setPauseReason] = useState('');
  const [who, setWho] = useState([0, 1]); // profile index per player slot
  const [mode, setMode] = useState<Mode>('solo');
  const [fx, setFx] = useState(effects.on);
  const [paused, setPaused] = useState(false);
  const [coop, setCoop] = useState(true); // two players: one team by default — it is what brings a couple back; rivals by choice
  const n = mode === 'together' ? 2 : 1; // bodies tracked at once; "turns" is two people, one at a time
  const energy0 = useRef([0, 0]);
  const [roundId,setRoundId]=useState(0);
  const [gameReady,setGameReady]=useState(false);
  const [historyPlayer,setHistoryPlayer]=useState('');
  const [historyGame,setHistoryGame]=useState('');
  const [workout,setWorkout]=useState<{who:string;steps:WorkoutStep[];index:number;skipped:number}|null>(null);
  const [sinceBreak,setSinceBreak]=useState(0);
  const [workoutDone,setWorkoutDone]=useState('');

  const [,presenceTick]=useState(0);
  useEffect(()=>{if(screen.at!=='brief' && screen.at!=='next' && screen.at!=='results' && screen.at!=='workout' && !(screen.at==='play' && paused))return;const id=setInterval(()=>presenceTick(v=>v+1),400);return()=>clearInterval(id);},[screen.at,paused]);
  const ready = ()=>canResume(players.map(p=>p.present),n,sim,document.hidden);
  const name = (slot: number) => db.profiles[who[slot]] ?? db.profiles[0];

  useEffect(() => { // every button press clicks, whoever pressed it: finger, mouse or hand
    const click = (e: MouseEvent) => (e.target as Element).closest?.('button') && sfx('click', { vol: 0.5 });
    addEventListener('click', click);
    return () => removeEventListener('click', click);
  }, []);

  // Pause: stop the frame loop (Shell context) and the audio clock, so rhythm games freeze too.
  const shell = useMemo(() => ({ paused, pause: () => { setPaused(true); void audio().suspend(); } }), [paused]);
  const resume = () => { setPaused(false); setPauseReason(''); void audio().resume(); };
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && screen.at === 'play' && shell.pause();
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [shell, screen.at]);

  const update = (next: typeof db) => { save(next, sim); setStorageWarning(storageStatus.warning); setDb(next); };
  const manageData=(next:typeof db)=>{
    if(!replaceDb(next,db,sim)){setStorageWarning(storageStatus.warning);return false;}
    setStorageWarning(storageStatus.warning);setDb(next);
    const selected=name(0),other=name(1),first=Math.max(0,next.profiles.indexOf(selected)),second=next.profiles.indexOf(other);
    setWho([first,second>=0&&second!==first?second:(first===0&&next.profiles.length>1?1:0)]);
    if(next.profiles.length<2)chooseMode('solo');
    setHistoryPlayer('');setSinceBreak(0);return true;
  };
  const saveFitness = (p:FitnessPrefs) => {
    const f=normalizeFitness(db.fitness,db.profiles);
    update({...db,fitness:{...f,prefs:f.prefs.map(old=>old.who===p.who?p:old)}});
  };
  const addFitness = (logs:FitnessLog[]) => {
    const f=normalizeFitness(db.fitness,db.profiles);
    update({...db,fitness:{...f,logs:[...f.logs,...logs]}});
  };
  const breakDue=()=>{const m=prefsFor(db.fitness,name(0)).remindMinutes;return m>0&&sinceBreak>=m*60;};
  const startRoutine=(steps:WorkoutStep[])=>{
    chooseMode('solo');setWorkoutDone('');setWorkout({who:name(0),steps:steps.map(s=>({...s})),index:0,skipped:0});go({at:'workout'});
  };
  const advanceRoutine=(skipped=false,alreadyLogged=false)=>{
    if(!workout)return;
    const step=workout.steps[workout.index],logs:FitnessLog[]=[];
    const skippedCount=workout.skipped+(skipped?1:0),next=workout.index+1;
    if(!skipped&&!alreadyLogged&&!isGame(step)){
      logs.push({who:workout.who,t:Date.now(),kind:step.kind,seconds:stepSeconds(step),points:0});
      if(step.kind==='rest')setSinceBreak(0);
    }
    if(next>=workout.steps.length){
      if(!skippedCount && workout.steps.some(isGame))logs.push({who:workout.who,t:Date.now(),kind:'routine',seconds:0,points:0});
      setWorkoutDone(skippedCount?'Routine ended · '+skippedCount+' step(s) skipped.':'Routine finished. Completed steps recorded.');
      setWorkout(null);go({at:'fitness'});
    }else{setWorkout({...workout,index:next,skipped:skippedCount});go({at:'workout'});}
    if(logs.length)addFitness(logs);
  };
  const leaveRoutine=()=>{if(confirm('End this routine? Completed steps stay in your activity history.')){setWorkout(null);setWorkoutDone('Routine ended early.');go({at:'fitness'});}};
  useEffect(() => {
    if(screen.at==='start'||starting||((screen.at==='tracking'||screen.at==='data')&&!feed.video))return;
    let missingSince = 0;
    const timer = window.setInterval(() => {
      if (!sim && trackerStatus.error) {
        const reason=trackerStatus.error;stopPose();trackerStatus.error='';setPaused(false);setPauseReason('');setError(reason);
        setWorkout(null);setScreen({at:screen.at==='setup'?'setup':'start'});return;
      }
      if (sim || screen.at !== 'play' || paused) { missingSince = 0; return; }
      const now = performance.now();
      if (players.slice(0, n).every(p => p.present)) { missingSince = 0; return; }
      missingSince ||= now;
      if (now - missingSince >= 1000) { setPauseReason('Tracking lost. Step back into view, then resume.'); shell.pause(); }
    }, 200);
    const hidden = () => { if (document.hidden && screen.at === 'play') { setPauseReason('App was hidden. Resume when ready.'); shell.pause(); } };
    document.addEventListener('visibilitychange', hidden);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', hidden); };
  }, [screen.at, n, paused, shell, starting]);
  useEffect(() => { const stop = () => { if (!sim) stopPose(); }; const restore = (e: PageTransitionEvent) => { if (e.persisted && !sim) { setPaused(false); setWorkout(null); setScreen({ at: 'start' }); setError('Camera was stopped while away. Press Start to reconnect.'); } }; window.addEventListener('pagehide', stop); window.addEventListener('pageshow', restore); return () => { window.removeEventListener('pagehide', stop); window.removeEventListener('pageshow', restore); stop(); }; }, []);

  useEffect(()=>{if(screen.at==='play')return;const h=document.querySelector<HTMLElement>('.screen h1,.screen h2');if(h){h.tabIndex=-1;h.focus({preventScroll:true});}},[screen.at]);
  const go = (s: Screen) => {
    if (s.at === 'play') { setRoundId(v=>v+1); setGameReady(false); setError(''); setPauseReason(''); setPaused(false); energy0.current = players.map((p) => p.energy); }
    if (s.at === 'brief') s.game.Play.warm(); // fetch the renderer and this game's code while the player reads how to play
    setScreen(s);
  };
  const chooseMode = (m: Mode) => { setMode(m); setPlayers(m === 'together' ? 2 : 1); };
  const toggleFx = () => { effects.on = !fx; setFx(!fx); try { localStorage.setItem('romp.fx', fx ? 'off' : 'on'); } catch { /* private mode */ } };
  const start = async (destination:'home'|'setup'='home') => {
    if (startingRef.current) return;
    startingRef.current = true; setStarting(true); setError('');
    void audio().resume(); // same reason: games are later started by a hand-dwell, which is not a user gesture
    void loadAudio().catch(()=>{}); // samples decode in the background; until then sounds fall back to synth blips
    try { await startPose(video.current!); }
    catch (e) {
      stopPose();
      return setError(cameraError(e));
    } finally { startingRef.current = false; setStarting(false); }
    go({ at: destination });
  };
  // Two people on stage play as one team where the game knows how; what they score is then kept apart from solo scores.
  const teamOf = (game: Game) => n === 2 && !!game.team && (coop || !!game.crew);
  const finish = (run: Round, gameScores: number[], gameNotes: string[][] = [], duration = 0) => {
    const team = teamOf(run.game), variant = variantOf(run.mode, team);
    const earned = gameScores.map((_, i) => roundPoints(players[i].energy,energy0.current[i],tuning.energyPerPoint));
    const seconds = [...run.seconds,...gameScores.map(()=>duration)];
    const scores = [...run.scores, ...gameScores], points = [...run.points, ...earned], notes = [...run.notes, ...gameScores.map((_, i) => gameNotes[i] ?? [])];
    if (mode === 'turns' && run.turn === 0) return go({ ...run, at: 'next', turn: 1, scores, points, notes, seconds });

    setSinceBreak(v=>v+(mode==='turns'?seconds.reduce((a,b)=>a+b,0):Math.max(0,...seconds)));
    if (run.practice) { addFitness(scores.map((_,i)=>({who:name(i),t:Date.now(),kind:run.game.id,seconds:seconds[i],points:points[i],...(metricsFromNotes(run.game.id,notes[i])?{metrics:metricsFromNotes(run.game.id,notes[i])}:{})}))); go({...run,at:'results',scores,points,notes,seconds,rewards:scores.map(()=>({stars:0,xp:0,newBest:false,levelUp:0,badges:[],challenges:[]}))}); return; }
    // Book the round one player at a time, comparing each player's progress before and after their own row lands.
    const t = Date.now(), id = run.game.id;
    let sessions = db.sessions;
    const rewards = scores.map((score, i): Reward => {
      const me = name(i), best = bestScore(sessions, me, id, run.stage, variant), level = levelOf(xpOf(sessions, me)).level;
      const hadBadges = badgesOf(sessions, me, t), hadDone = dailyChallenges(sessions, me, NAMES, t).filter((c) => c.done).map((c) => c.id);
      const stars = starsFor(id, run.stage, score, variant), newBest = score > best;
      const xp = sessionXp({ points: points[i], stars, stage: run.stage, newBest });
      sessions = [...sessions, { t, game: id, who: me, score, points: points[i], stage: run.stage, stars, xp, seconds:seconds[i], notes:notes[i], ...(variant ? { variant } : {}) }];
      const challenges = dailyChallenges(sessions, me, NAMES, t).filter((c) => c.done && !hadDone.includes(c.id));
      sessions = [...sessions, ...challenges.map((c) => ({ t, game: `bonus:${c.id}`, who: me, score: 0, points: 0, xp: CHALLENGE_XP }))];
      const levelNow = levelOf(xpOf(sessions, me)).level;
      return { stars, xp: xp + challenges.length * CHALLENGE_XP, newBest, levelUp: levelNow > level ? levelNow : 0, badges: badgesOf(sessions, me, t).filter((b) => !hadBadges.includes(b)), challenges: challenges.map((c) => c.text) };
    });
    update({ ...db, sessions });
    go({ ...run, at: 'results', scores, points, rewards, notes, seconds });
    rewards.forEach((r) => Array.from({ length: r.stars }, (_, k) => setTimeout(() => sfx('select', { vol: 0.8, rate: 1 + k * 0.25, jitter: 0 }), 500 + k * 350))); // one chime per star as it pops

    if (rewards.some((r) => r.stars)) jingle('win');
    if (rewards.some((r) => r.levelUp)) say('level_up');
    else if (rewards.some((r) => r.challenges.length)) say('mission_completed');
    else if (rewards.some((r) => r.newBest)) say('new_highscore');
    else if (scores.length === 2 && scores[0] === scores[1] && !team) say('its_a_tie');
    else if (rewards.some((r) => r.stars === 3)) say('congratulations');
  };
  const play = (game: Game, stage: number, gameMode: string, practice?: Practice,options?:PracticeOptions) => { if(!ready())return; go({ at: 'play', game, stage, mode: gameMode, practice, practiceOptions:normalizePracticeOptions(game.id,practice,options,mode==='solo'), turn: 0, scores: [], points: [], rewards: [], notes: [], seconds: [] }); };
  const cycle = (slot: number) => setWho((w) => w.map((v, i) => (i === slot ? (v + 1) % db.profiles.length : v)));
  const rename = (slot: number) => {
    const old = name(slot), next = prompt('Name', old)?.trim();
    if (!next || next === old) return;
    try{update(renameProfile(db,old,next));}catch(e){setError(e instanceof Error?e.message:'Could not rename player.');}
  };

  const visibleGames=filterLibrary(GAMES,n,query,category,favorites);
  const slots = mode === 'solo' ? [0] : [0, 1];
  const clash = slots.length === 2 && name(0) === name(1);
  // A stage is open if any of the people about to play has opened it.
  const open = (game: Game, gameMode = '') => Math.max(...slots.map((i) => unlockedStage(db.sessions, name(i), game.id, variantOf(gameMode, teamOf(game)))));
  const party = screen.at === 'results' && screen.rewards.some((r) => r.stars === 3 || r.levelUp || r.newBest);
  return (
    <Shell.Provider value={shell}>
      <video aria-hidden="true" className={screen.at === 'tracking' ? 'mirror bright' : 'mirror'} ref={video} muted playsInline />
      {screen.at !== 'tracking' && <Backdrop ingame={screen.at === 'play'} />}
      {screen.at === 'start' && (
        <div className="screen start-screen" style={{ alignItems: 'center', justifyContent: 'safe center', textAlign: 'center', gap: '2rem' }}>
          <Logo huge />
          <h2>Romp · Motion Games</h2>
          <p className="dim">Ten motion-controlled games with camera tracking.</p>
          <p className="dim">Unofficial personal-use fork. Original project: @yem.cube on Instagram.</p>
          <div className="row" style={{ justifyContent: 'center' }}>
            {['📺 Stand the tablet under the TV', '🚶 Step back till your whole body shows', '✊ Point at a button, close your fist to press'].map((t) => <span className="goal" key={t}>{t}</span>)}
          </div>
          <button className="primary giant" disabled={starting} onClick={()=>void start()}>{starting ? 'Starting camera…' : 'Start'}</button>
          <p className="dim" role="status">{online?(offlineReady?'App shell saved on this device':'Online'):'Offline · camera models may need a previous online session'}</p>
          <button disabled={starting} onClick={()=>{setError('');go({at:'setup'});}}>Device setup</button>
          <button disabled={starting} onClick={()=>{setDataFromStart(true);go({at:'data'});}}>Profiles and data</button>
          <button disabled={starting} onClick={()=>{setTrackingFromSetup(false);setTrackingFromStart(true);go({at:'tracking'});}}>Camera and tracking settings</button>
          {error && <p role="alert" className="error">{error}</p>}
        </div>
      )}
      {screen.at==='setup'&&<DeviceSetup starting={starting} error={error} connect={()=>void start('setup')} disconnect={()=>{stopPose();trackerStatus.error='';setError('');}} finish={()=>go({at:'home'})} settings={()=>{setTrackingFromSetup(true);go({at:'tracking'});}} back={()=>{if(feed.video||sim&&perf.delegate==='sim')go({at:'home'});else go({at:'start'});}}/>}
      {screen.at === 'home' && (
        <div className="screen game-library" ref={libraryView}>
          <header className="library-header">
            <div className="library-brand"><Logo /><span className="dim">{sim ? 'Simulation · separate scores' : 'Motion games'}</span></div>
            <p className="dim num"><Fps /> · {online?'Online':'Offline'}</p>
            <nav className="library-nav" aria-label="Main navigation">
            <button className="ghost" data-touch-only onClick={toggleFullscreen}>{fullscreen?'Exit fullscreen':'Fullscreen'}</button>
            <button className="ghost" onClick={toggleFx}>✨ Glow {fx ? 'on' : 'off'}</button>
            <button className="ghost" onClick={() => {setTrackingFromSetup(false);setTrackingFromStart(false);go({ at: 'tracking' });}}>🎯 Tracking</button>
            <button className="ghost" onClick={() => go({ at: 'badges' })}>🏅 Badges</button>
            <button className="ghost" onClick={() => {setWorkoutDone('');go({at:'fitness'});}}>Fitness</button>
            <button className="ghost" onClick={() => go({ at: 'stats' })}>📊 Stats</button>
            <button className="ghost" onClick={()=>go({at:'training'})}>Training & cups</button>
            <button className="ghost" data-touch-only onClick={()=>go({at:'setup'})}>Device setup</button>
            <button className="ghost" data-touch-only onClick={()=>{setDataFromStart(false);go({at:'data'});}}>Profiles &amp; data</button>
            </nav>
          </header>
          {fsNotice&&<p className="error" role="status">{fsNotice}</p>}
          {storageWarning && <p className="error" role="status">{storageWarning}</p>}
          {error && <p className="error" role="alert">{error}</p>}
          <div className="top">
            <div className="panel">
              <div className="seg">
                {(Object.keys(MODES) as Mode[]).map((m) => <button key={m} aria-pressed={mode === m} disabled={m!=='solo'&&db.profiles.length<2} onClick={() => chooseMode(m)}>{MODES[m]}</button>)}
              </div>
              {slots.map((i) => (
                <div className="row profile-row" key={i}>
                  <Player sessions={db.sessions} who={name(i)} tone={PLAYER_COLORS[i]} />
                  <span className="grow" />
                  <button className="ghost" onClick={() => cycle(i)}>Switch</button>
                  <button className="ghost" onClick={() => rename(i)}>Rename</button>
                </div>
              ))}
              {clash && <p className="error">Pick two different players.</p>}
            </div>
            <div className="panel">
              <h2>🎯 Daily quests · {name(0)}</h2>
              {dailyChallenges(db.sessions, name(0), NAMES).map((c) => (
                <div key={c.id} className={c.done ? 'quest done' : 'quest'}>
                  <span className="tick">{c.done ? '✓' : ''}</span>
                  <span className="what num">{c.text} <span className="dim">{c.have} / {c.goal}</span></span>
                  <span className="xp">+{CHALLENGE_XP} XP</span>
                  <span className="meter"><i style={{ width: `${(100 * c.have) / c.goal}%` }} /></span>
                </div>
              ))}
            </div>
          </div>
          <section className="library-tools" aria-label="Game filters">
            <div className="row"><h1 className="grow">Game library</h1><span className="dim" role="status">{visibleGames.length} of {GAMES.length} games</span>
              <label className="library-search"><span>Search games</span><input type="search" placeholder="Name or movement…" value={query} onChange={e=>setQuery(e.target.value)} /></label>
              {query&&<button className="ghost" data-touch-only onClick={()=>setQuery('')}>Clear</button>}
            </div>
            <div className="row category-row" aria-label="Categories">{CATEGORIES.map(c=><button key={c} aria-pressed={category===c} onClick={()=>setCategory(c)}>{c}</button>)}</div>
          </section>
          <div className="cards">
            {visibleGames.map((g) => (
              <article className="game-tile" key={g.id} style={toneOf(g)}>
              <button className="card" disabled={clash} onClick={() => go({ at: 'brief', game: g, stage: open(g), mode: '' })}>
                <span className="icon" aria-hidden="true">{g.icon}</span>
                <span className="game-category">{GAME_CATEGORY[g.id]}</span>
                <b>{g.name}</b>
                <small>{g.blurb}</small>
                <span className="meta num"><span className="pill">Stage {open(g)}</span><Stars n={bestStars(db.sessions, name(0), g.id, open(g))} /></span>
              </button>
              <button className="favorite-button" data-touch-only aria-label={(favorites.includes(g.id)?'Remove ':'Add ')+g.name+(favorites.includes(g.id)?' from favorites':' to favorites')} aria-pressed={favorites.includes(g.id)} onClick={()=>toggleFavorite(g.id)}>{favorites.includes(g.id)?'♥':'♡'}</button>
              </article>
            ))}
          </div>
          {!visibleGames.length&&<div className="panel empty-library"><h2>No games match</h2><p className="dim">Try another category or search. Add favorites with the heart on a game tile.</p><button onClick={()=>{setQuery('');setCategory('All');}}>Show all games</button></div>}
        </div>
      )}
      {screen.at==='home'&&<div className="library-scroll-controls" aria-label="Game library scrolling">
        <button aria-label="Scroll game library up" onClick={()=>libraryView.current?.scrollBy({top:-Math.max(180,innerHeight*.55),behavior:'auto'})}>↑</button>
        <button aria-label="Scroll game library down" onClick={()=>libraryView.current?.scrollBy({top:Math.max(180,innerHeight*.55),behavior:'auto'})}>↓</button>
      </div>}
      {screen.at==='training'&&<div className="screen gameplay-scroll">
        <div className="row"><h1 className="grow">Training &amp; cups</h1><button className="ghost" onClick={()=>go({at:'home'})}>← Back</button></div>
        <TrainingHub db={db} who={name(0)} onTrain={(id,practice,options)=>{chooseMode('solo');const game=GAMES.find(g=>g.id===id)!;go({at:'brief',game,stage:1,mode:'',practice,practiceOptions:options});}} onCompete={id=>{chooseMode('solo');const game=GAMES.find(g=>g.id===id)!;go({at:'brief',game,stage:1,mode:''});}}/>
      </div>}
      {screen.at==='data'&&<div className="screen tracking-screen data-screen">
        <div className="row"><h1 className="grow">Profiles &amp; data</h1><span className="dim">{sim?'Simulation data only':'Real-camera data only'} · Touch or mouse controls</span><button className="ghost" onClick={()=>go({at:dataFromStart?'start':'home'})}>← Back</button></div>
        <DataManager db={db} simulation={sim} initialPlayer={name(0)} onReplace={manageData} warning={storageWarning}/>
      </div>}
      {screen.at==='fitness' && <div className="screen tracking-screen fitness-screen">
        <div className="row"><h1 className="grow">Fitness</h1><span className="dim">Touch or mouse controls</span><button className="ghost" onClick={()=>go({at:'home'})}>← Back</button></div>
        {workoutDone&&<p role="status">{workoutDone}</p>}{storageWarning&&<p role="status" className="error">{storageWarning}</p>}
        {breakDue()&&<div className="panel row"><p className="grow">Your play-time reminder is due. Take a break whenever you're ready.</p><button onClick={()=>startRoutine([newStep('rest')])}>Start break timer</button><button onClick={()=>setSinceBreak(0)}>Dismiss reminder</button></div>}
        <FitnessDashboard key={name(0)} who={name(0)} data={db.fitness} sessions={db.sessions} onSave={saveFitness} onStart={startRoutine} warning={storageWarning} simulation={sim}/>
      </div>}
      {screen.at==='workout' && workout && <div className="screen tracking-screen fitness-screen">
        <div className="row"><h1 className="grow">{workout.who} · Routine</h1><span className="dim">Touch or mouse controls</span><button onClick={leaveRoutine}>End routine</button></div>
        {error&&<p className="error" role="alert">{error}</p>}
        {breakDue()&&<p className="dim" role="status">Break reminder: consider taking a recovery interval before the next game.</p>}
        <RoutineStep key={workout.index} step={workout.steps[workout.index]} index={workout.index} total={workout.steps.length} ready={ready()} onDone={()=>advanceRoutine()} onSkip={()=>advanceRoutine(true)} onPlay={()=>{const step=workout.steps[workout.index];const game=GAMES.find(g=>g.id===step.kind);if(game&&ready())play(game,1,step.kind==='slice'&&step.practice==='gentle'?'zen':'',step.practice);}}/>
      </div>}
      {screen.at === 'brief' && (() => {
        const { game } = screen, team = teamOf(game), variant = variantOf(screen.mode, team), opened = screen.practice ? STAGES : open(game, screen.mode);
        return (
          <div className="screen gameplay-scroll" style={toneOf(game)}>
            <div className="row"><h1 className="grow">{game.name}</h1><button className="ghost" onClick={() => go({ at: 'home' })}>← Back</button></div>
            <div className="brief">
              <div className="hero"><span>{game.icon}</span></div>
              <div className="col" style={{ gap: '1.3rem' }}>
                <div className="steps">{game.how.split('. ').map((step, i) => <p key={i} style={vars({ '--i': i })}>{step.replace(/\.$/, '')}</p>)}</div>
                {(game.modes || (n === 2 && game.team && !game.crew)) && (
                  <div className="row">
                    {game.modes && <div className="seg">{game.modes.map((m) => <button key={m.id} aria-pressed={screen.mode === m.id} onClick={() => go({ ...screen, mode: m.id, stage: Math.min(screen.stage, screen.practice ? STAGES : open(game, m.id)) })}>{m.name}</button>)}</div>}
                    {n === 2 && game.team && !game.crew && <div className="seg"><button aria-pressed={coop} onClick={() => setCoop(true)}>🤝 Team</button><button aria-pressed={!coop} onClick={() => setCoop(false)}>⚔️ Versus</button></div>}
                    <span className="dim">{[game.modes?.find((m) => m.id === screen.mode)?.blurb, n === 2 && game.team ? (team ? 'One shared score: you win or lose together' : 'Highest score wins') : ''].filter(Boolean).join(' · ')}</span>
                  </div>
                )}
                <div className="row"><span className="label">Round type</span><div className="seg">
                  <button aria-pressed={!screen.practice} onClick={()=>go({...screen,practice:undefined,practiceOptions:undefined,stage:Math.min(screen.stage,open(game,screen.mode))})}>Ranked</button>
                  <button aria-pressed={!!screen.practice} onClick={()=>go({...screen,practice:'gentle',practiceOptions:undefined})}>Practice</button>
                </div></div>
                {screen.practice && <div className="col"><div className="seg">{(Object.keys(PRACTICE) as Practice[]).map(p=><button key={p} aria-pressed={screen.practice===p} onClick={()=>go({...screen,practice:p,practiceOptions:{...screen.practiceOptions,seconds:PRACTICE[p].seconds}})}>{PRACTICE[p].label}</button>)}</div>
                  <p className="dim">{screen.practiceOptions?.seconds??PRACTICE[screen.practice].seconds}s · {PRACTICE[screen.practice].hint} · All stages available. Practice does not save ranked scores or award XP.</p>
                  {isMotion(game.id)&&<div className="panel practice-options"><b>Practice setup</b><div className="row"><span>Duration</span>{DURATIONS.map(seconds=><button key={seconds} aria-pressed={(screen.practiceOptions?.seconds??PRACTICE[screen.practice!].seconds)===seconds} onClick={()=>go({...screen,practiceOptions:{...screen.practiceOptions,seconds}})}>{seconds}s</button>)}</div>
                  <div className="row"><button disabled={mode!=='solo'} aria-pressed={!!screen.practiceOptions?.adaptive&&mode==='solo'} onClick={()=>go({...screen,practiceOptions:{...screen.practiceOptions,adaptive:!screen.practiceOptions?.adaptive}})}>Adaptive difficulty</button><button aria-pressed={!!screen.practiceOptions?.guided} onClick={()=>go({...screen,practiceOptions:{...screen.practiceOptions,guided:!screen.practiceOptions?.guided}})}>Guided hints</button></div><p className="dim">Adaptive play is solo-only; fixed difficulty keeps versus and take-turns practice comparable.</p></div>}</div>}
                <div className="path">
                  {Array.from({ length: STAGES }, (_, k) => k + 1).map((st) => (
                    <span key={st} className="row" style={{ gap: 0 }}>
                      {st > 1 && <span className={st <= opened ? 'link open' : 'link'} />}
                      <button className="node" aria-pressed={screen.stage === st} disabled={st > opened} onClick={() => go({ ...screen, stage: st })}>
                        {st > opened ? '🔒' : st}
                        {st <= opened && <small><Stars n={bestStars(db.sessions, name(0), game.id, st, variant)} /></small>}
                      </button>
                    </span>
                  ))}
                </div>
                {!screen.practice && <div className="goals num">
                  {starGoals(game.id, screen.stage, variant).map((goal, k) => <span className="goal" key={k}><Stars n={k + 1} /> {goal}</span>)}
                  <span className="dim">Two stars open the next stage · best here {bestScore(db.sessions, name(0), game.id, screen.stage, variant)}</span>
                </div>}
                {screen.practice && <div className="panel movement-check"><b>Movement check</b><p className="dim">{game.id==='run'?'Lean to either side, then try a comfortable duck or jump if appropriate.':game.id==='levelline'||game.id==='motionmix'?'Check your body tracking and comfortable side movement.':'Show both hands and move one across your zone.'}</p>{players.slice(0,n).map((p,i)=><p key={i} className="num">P{i+1}: {sim?'Keyboard / mouse simulation':!p.present?'Not detected':(game.id==='run'||game.id==='levelline'||game.id==='motionmix')?(isAir(p)?'Jump detected':isLow(p)?'Duck detected':p.steer>.35?'Right detected':p.steer<-.35?'Left detected':'Neutral detected'):`${p.hands.filter(h=>h.seen).length}/2 hands visible`}</p>)}</div>}
                <div className="row"><button className="primary giant" disabled={!ready()} onClick={() => play(game, Math.min(screen.stage, opened), screen.mode,screen.practice,screen.practiceOptions)}>{screen.practice?'Start practice':'Play'}</button><span role="status" className="dim">{ready()?'Ready to play':`Step into view: ${players.slice(0,n).filter(p=>p.present).length}/${n} players detected`}</span></div>
              </div>
            </div>
          </div>
        );
      })()}
      {screen.at === 'play' && <screen.game.Play key={roundId} n={n} practice={screen.practice} practiceOptions={screen.practiceOptions} names={mode==='turns'?[name(screen.turn)]:slots.map(name)} stage={screen.stage} mode={screen.mode} team={teamOf(screen.game)} best={screen.practice ? 0 : bestScore(db.sessions, name(mode === 'turns' ? screen.turn : 0), screen.game.id, screen.stage, variantOf(screen.mode, teamOf(screen.game)))} onReady={()=>setGameReady(true)} onEnd={(scores, notes, seconds) => finish(screen, scores, notes, seconds)} onError={(message) => { resume(); setError(message); go({ at: workout?'workout':'home' }); }} />}
      {screen.at === 'play' && paused && (
        <div className="pause">
          <div className="panel">
            <h1>Paused</h1>
            <p className="muted">{pauseReason || 'Round paused.'}</p><p className="muted">Resume, restart this turn, or leave for home. Unfinished rounds are not saved.</p>
            <div className="row" style={{ justifyContent: 'center' }}>
              <button className="primary" disabled={!ready()} onClick={()=>{if(ready())resume();}}>Keep playing</button>
              <button disabled={!ready()||!gameReady} onClick={()=>{if(ready()&&gameReady){resume();go({...screen,at:'play'});}}}>Restart turn</button>
              <button onClick={() => { resume(); go({ at: workout?'workout':'home' }); }}>{workout?'Return to routine':'Back to home'}</button>
            </div>
          </div>
        </div>
      )}
      {screen.at === 'next' && (
        <div className="screen" style={{ alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
          <h1>{name(0)} scored <span className="crown num">{screen.scores[0]}</span></h1>
          <h2>{name(1)}, you are up! {name(0)}, step out of view.</h2>
          <button className="primary giant" disabled={!ready()} onClick={() => {if(ready())go({ ...screen, at: 'play' });}}>Ready</button><p role="status">{ready()?'Player ready':'Step into view'}</p>
        </div>
      )}
      {screen.at === 'results' && (
        <div className="screen" style={{ alignItems: 'center' }}>
          {party && <Confetti />}
          <h1>{screen.game.icon} {screen.game.name}{screen.mode ? ` ${screen.game.modes?.find((m) => m.id === screen.mode)?.name}` : ''} · stage {screen.stage}{screen.practice?' · Practice':''}{teamOf(screen.game) ? ' · team' : ''}</h1>
          {screen.scores.length===2&&!teamOf(screen.game)&&<p className="match-summary" role="status">{screen.scores[0]===screen.scores[1]?'Draw — equal scores':name(screen.scores[0]>screen.scores[1]?0:1)+' wins by '+Math.abs(screen.scores[0]-screen.scores[1])+' points'} · Same stage and mode</p>}
          <div className="results">
            {screen.scores.map((score, i) => {
              const r = screen.rewards[i], top = screen.scores.length === 2 && score > screen.scores[1 - i] && !teamOf(screen.game);
              let toast = 0;
              return (
                <div className="panel result" key={i} style={vars({ '--tone': PLAYER_COLORS[i] })}>
                  <h2>{top && <span className="crown">👑 </span>}{name(i)}</h2>
                  <p className="score num"><CountUp to={score} /></p>
                  {!screen.practice && <div className="bigstars">{[0, 1, 2].map((k) => <span key={k} className={k < r.stars ? 'on' : ''} style={vars({ '--i': k })}>★</span>)}</div>}
                  {(()=>{const m=metricsFromNotes(screen.game.id,screen.notes[i]);return m&&<div className="result-metrics"><span>Accuracy <b>{accuracy(m)===null?'—':accuracy(m)+'%'}</b></span><span>Best streak <b>{m.bestStreak}</b></span></div>;})()}
                  {screen.notes[i]?.length > 0 && <p className="dim num notes">{screen.notes[i].join(' · ')}</p>}
                  <p className="num">{screen.seconds[i]}s active · {screen.points[i]} activity points{!screen.practice && ` · +${r.xp} XP`}</p>{screen.practice && <p className="dim">Practice activity recorded separately; not saved to rankings.</p>}
                  <Player sessions={db.sessions} who={name(i)} tone={PLAYER_COLORS[i]} />
                  {r.newBest && <p className="toast gold" style={vars({ '--i': toast++ })}>🏆 New best!</p>}
                  {r.levelUp > 0 && <p className="toast pink" style={vars({ '--i': toast++ })}>⬆️ Level up! You are level {r.levelUp}</p>}
                  {r.challenges.map((c) => <p key={c} className="toast green" style={vars({ '--i': toast++ })}>🎯 Quest done: {c}</p>)}
                  {r.badges.map((b) => <p key={b} className="toast gold" style={vars({ '--i': toast++ })}>{BADGE_ICON[b]} Badge: {BADGES.find((x) => x.id === b)!.name}</p>)}
                  {!screen.practice && r.stars < 3 && <p className="dim num">Next star at {starGoals(screen.game.id, screen.stage, variantOf(screen.mode, teamOf(screen.game)))[r.stars]}</p>}
                </div>
              );
            })}
          </div>
          {breakDue()&&<p role="status" className="dim">Play-time reminder: take a recovery break when ready.</p>}
          <div className="row" style={{ justifyContent: 'center' }}>
            {workout?<button className="primary" onClick={()=>advanceRoutine(false,true)}>Continue routine</button>:<>
            <button className="primary" disabled={!ready()} onClick={() => play(screen.game, screen.stage, screen.mode,screen.practice,screen.practiceOptions)}>Play again</button>
            {screen.stage < (screen.practice?STAGES:open(screen.game, screen.mode)) && <button disabled={!ready()} onClick={() => play(screen.game, screen.stage + 1, screen.mode,screen.practice,screen.practiceOptions)}>Next stage →</button>}
            <button onClick={() => go({ at: 'home' })}>Home</button><button onClick={()=>go({at:'fitness'})}>Fitness</button></>}
          </div>
        </div>
      )}
      {screen.at === 'tracking' && (
        <div className="screen tracking-screen">
          <TrackingView />
          <div className="row"><h1 className="grow">🎯 Tracking</h1><button className="ghost" onClick={()=>go({at:trackingFromSetup?'setup':trackingFromStart?'start':'home'})}>← Back</button></div>
          <TrackingControls restart={()=>{stopPose();go({at:trackingFromSetup?'setup':'start'});}} />
        </div>
      )}
      {screen.at === 'badges' && (
        <div className="screen">
          <div className="row"><h1 className="grow">🏅 Badges · {name(0)} <span className="dim num">{badgesOf(db.sessions, name(0)).length} / {BADGES.length}</span></h1><button className="ghost" onClick={() => go({ at: 'home' })}>← Back</button></div>
          <div className="badges">
            {BADGES.map((b, i) => {
              const has = badgesOf(db.sessions, name(0)).includes(b.id);
              return <div key={b.id} className={has ? 'badge has' : 'badge'} style={vars({ '--i': i })}><em>{BADGE_ICON[b.id]}</em><b>{b.name}</b><small>{b.how}</small></div>;
            })}
          </div>
        </div>
      )}
      {screen.at === 'stats' && (
        <div className="screen gameplay-scroll">
          <div className="row"><h1 className="grow">📊 Stats</h1><button className="ghost" onClick={() => go({ at: 'home' })}>← Back</button></div>
          <div className="split">
            <div className="panel">
              <table className="num">
                <thead><tr><th>Player</th><th>Level</th><th>Stars</th><th>Today</th><th>7 days</th><th>Streak</th></tr></thead>
                <tbody>
                  {db.profiles.map((p) => {
                    const s = summary(db.sessions, p);
                    return <tr key={p}><td>{p}</td><td>{levelOf(xpOf(db.sessions, p)).level}</td><td><span className="stars">★</span> {totalStars(db.sessions, p)}</td><td>{s.today} / {DAY_GOAL}</td><td>{s.week}</td><td>🔥 {s.streak}</td></tr>;
                  })}
                </tbody>
              </table>
            </div>
            <div className="panel">
              <table className="num">
                <thead><tr><th>Best score</th>{db.profiles.map((p) => <th key={p}>{p}</th>)}</tr></thead>
                <tbody>
                  {GAMES.map((g) => {
                    const best = db.profiles.map((p) => summary(db.sessions, p).best[g.id] ?? 0), top = Math.max(...best);
                    return <tr key={g.id}><td>{g.icon} {g.name}</td>{best.map((v, i) => <td key={i} className={v && v === top ? 'lead' : ''}>{v || '—'}</td>)}</tr>;
                  })}
                </tbody>
              </table>
            </div>
          </div>
          <PerformanceReport db={db} initialPlayer={name(0)}/>
          {(()=>{
            const who=db.profiles.includes(historyPlayer)?historyPlayer:name(0), history=sessionHistory(db.sessions,who,historyGame), totals=sessionTotals(history);
            return <div className="panel session-history"><div className="row"><h2 className="grow">Session history</h2><label>Player <select value={who} onChange={e=>setHistoryPlayer(e.target.value)}>{db.profiles.map(p=><option key={p}>{p}</option>)}</select></label><label>Game <select value={historyGame} onChange={e=>setHistoryGame(e.target.value)}><option value="">All games</option>{GAMES.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label></div>
              <p className="num">{totals.rounds} rounds · {Math.floor(totals.seconds/60)}m {totals.seconds%60}s measured active time ({totals.counted} timed rounds) · {totals.points} activity points</p>
              {history.length ? <table className="num"><thead><tr><th>Date</th><th>Game</th><th>Stage</th><th>Score</th><th>Time</th><th>Activity / details</th></tr></thead><tbody>{history.slice(0,20).map((s,i)=><tr key={i}><td>{new Date(s.t).toLocaleDateString()}</td><td>{NAMES[s.game]??s.game}{s.variant?' · '+s.variant:''}</td><td>{s.stage??1}</td><td>{s.score}</td><td>{s.seconds===undefined?'—':s.seconds+'s'}</td><td>{s.points} pts {s.notes?.length?' · '+s.notes.join(' · '):''}</td></tr>)}</tbody></table>:<p className="dim">No ranked sessions yet.</p>}
            </div>;
          })()}
        </div>
      )}
      {screen.at !== 'start' && screen.at !== 'tracking' && screen.at!=='data' && screen.at!=='setup' && <Presence small={screen.at === 'play'} />}
      {screen.at!=='setup' && screen.at!=='data' && screen.at!=='fitness' && screen.at!=='workout' && !(workout && screen.at==='results') && ((screen.at !== 'play' && screen.at !== 'start') || paused) && <HandCursor />}
    </Shell.Provider>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load',()=>{void navigator.serviceWorker.register('/sw.js').then(r=>r.update()).catch(()=>{});});
}

