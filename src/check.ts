import { practiceOptions, validMetrics, metricsFromNotes, accuracy, freshAdapt, observeCue, adaptiveFactors, competition, leaderboard, recommend, skillSummary } from "./advanced.ts";
import { makeBackup, readBackup, addProfile, renameProfile, removeProfile, resetHistory, resetAll, dataCounts, csvCell, rankedCsv, fitnessCsv, performanceReport, MAX_BACKUP_BYTES } from "./data-tools.ts";
import { replaceDb, savedCopy, type Db } from "./stats.ts";
import { CATEGORIES, GAME_CATEGORY, filterLibrary, favoriteKey, parseFavorites, menuDwell } from "./library-ui.ts";
import { GAME_IDS, MOTION_GAMES } from './game-catalog.ts';
import { cueAt, duration, period, freshPlayer, stepPlayer, closeCue, type Input } from './motion-core.ts';
import { normalizeFitness, normalizePrefs, defaultSteps, stepSeconds, renameFitness, fitnessReport, timerRemaining } from "./fitness.ts";
import { practiceRules, gameplaySeconds, roundPoints, canResume, startLives, loseLife, eliminated } from "./gameplay.ts";
import { sessionHistory, sessionTotals } from "./stats.ts";
import { normalizeSettings, defaults, cameraConstraints, gain, percentile, neutralFrom, reachFrom, slowStreak } from "./tracking-settings.ts";
// The one runnable check: `npm run check`. Fails if the input maths or the streak logic breaks.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { assignSlots, frameClock, handInZone, isAir, isLow, palm, leanOf, limbAngles, OneEuro, poseMatch, tuning } from './pose.ts';
import { summary, DAY_GOAL, parseDb, storageKey, load, save } from './stats.ts';
import { STARS, STAGES, BADGES, badgesOf, bestStars, dailyChallenges, levelOf, sessionXp, starGoals, starsFor, unlockedStage, variantOf, xpOf } from './meta.ts';

// A body: shoulders 0.1 apart (camera frame, aspect 1) centred at cx, wrists wherever we put them.
const body = (cx: number, sw = 0.1, wrist = { x: cx, y: 0.5 }) => {
  const lm = Array.from({ length: 33 }, () => ({ x: cx, y: 0.5, z: 0, visibility: 1 }));
  lm[11] = { ...lm[11], x: cx + sw / 2 };
  lm[12] = { ...lm[12], x: cx - sw / 2 };
  for (const k of [15, 17, 19]) lm[k] = { ...lm[k], ...wrist }; // the whole hand: wrist and both knuckles
  return lm;
};

// Body-relative: the same reach reads the same wherever the player stands, however far back.
const reach = (cx: number, sw: number) => handInZone(body(cx, sw, { x: cx - sw, y: 0.5 }), 15, 1, 2).x;
assert.ok(Math.abs(reach(0.3, 0.1) - reach(0.7, 0.05)) < 1e-9);
assert.ok(Math.abs(reach(0.3, 0.1) - 1 / tuning.reachX[1]) < 1e-9); // camera-left = screen-right (mirror)
assert.equal(handInZone(body(0.5, 0.1, { x: 0, y: 0.5 }), 15, 1, 1).x, 1); // clamped to the zone

// Slots: biggest bodies play, screen-left is P1. Camera x is mirrored, so camera-right = screen-left.
const [p1, p2] = assignSlots([body(0.2), body(0.8), body(0.5, 0.02)], 1, 2);
assert.equal(p1[0].x, 0.8);
assert.equal(p2[0].x, 0.2);
assert.equal(assignSlots([body(0.2), body(0.8, 0.2)], 1, 1)[0][0].x, 0.8); // solo: the nearer person

// Lean: shoulders shifted toward camera-left = screen-right = positive. Standing straight = 0.
const leaning = body(0.5);
leaning[23] = { ...leaning[23], x: 0.55 };
leaning[24] = { ...leaning[24], x: 0.55 };
assert.ok(leanOf(leaning, 1) > 0.4 && leanOf(body(0.5), 1) === 0);

// Limb angles are screen-space, y up: an arm raised straight overhead reads +90°.
const armUp = body(0.5);
armUp[13] = { ...armUp[13], x: armUp[11].x, y: 0.3 };
assert.ok(Math.abs(limbAngles(armUp, 1)[0] - Math.PI / 2) < 1e-9);

// Pose match: identical = 100, wraps around ±180°, arms flung the wrong way = 0.
const tPose = [Math.PI, Math.PI, 0, 0, -1.6, -1.6, -1.5, -1.5];
assert.equal(poseMatch(tPose, tPose), 100);
assert.equal(poseMatch(tPose, tPose.map((a, i) => (i < 2 ? -Math.PI + 0.01 : a))), 100);
assert.equal(poseMatch(tPose, tPose.map((a, i) => (i < 4 ? a + Math.PI / 2 : a))), 0);

// One-Euro: a jittering still hand is calmed at least 3x; a fast move is followed with little lag.
const still = new OneEuro(() => 1.2, () => 3), fast = new OneEuro(() => 1.2, () => 3);
let spread = 0, out = 0;
for (let k = 0; k < 120; k++) { out = still.next(0.5 + (k % 2 ? 0.02 : -0.02), 1 / 30); if (k > 30) spread = Math.max(spread, Math.abs(out - 0.5)); }
assert.ok(spread < 0.02 / 3, `jitter only reduced to ${spread}`);
for (let k = 0; k < 30; k++) out = fast.next(k / 10, 1 / 30); // 3 zone-units per second
assert.ok(2.9 - out < 0.25, `lagging ${2.9 - out} behind a fast hand`);

// The palm: a blend of wrist and knuckles, so one noisy point moves it by only its share; hidden points drop out.
const hand = body(0.5);
hand[19] = { ...hand[19], x: 0.6 };
assert.ok(Math.abs(palm(hand, 15).x - 0.53) < 1e-9);
hand[19] = { ...hand[19], visibility: 0 };
assert.ok(Math.abs(palm(hand, 15).x - 0.5) < 1e-9);

// Streak: consecutive goal-days, still alive if today hasn't been played yet.
const at = (daysAgo: number, points: number) =>
  ({ t: Date.now() - daysAgo * 864e5, game: 'slice', who: 'A', score: points, points });
assert.equal(summary([at(1, DAY_GOAL), at(2, DAY_GOAL), at(4, DAY_GOAL)], 'A').streak, 2);
assert.equal(summary([at(0, DAY_GOAL - 1), at(2, DAY_GOAL)], 'A').streak, 0);
assert.equal(summary([at(0, 30), at(0, 30)], 'A').today, 60);
assert.equal(summary([at(0, 30)], 'B').total, 0);
assert.equal(summary([at(0, 30), at(6, 30), at(8, 30)], 'A').week, 60);

// Progression: stars come from score vs stage goals; two stars open the next stage; XP and levels follow.
assert.deepEqual(starGoals('slice', 1), [40, 80, 130]);
assert.equal(starsFor('slice', 1, 100), 2);
assert.ok(starGoals('slice', 3)[0] > 40);
// Variants: a mode has its own goals, a team is asked for 1.8x, and neither opens the standard mode's stages.
assert.deepEqual(starGoals('slice', 1, 'classic'), [30, 70, 120]);
assert.deepEqual(starGoals('slice', 1, 'team'), starGoals('slice', 1).map((v) => Math.round(v * 1.8)));
assert.deepEqual(starGoals('slice', 1, 'classic+team'), [54, 126, 216]);
assert.equal(variantOf('classic', true), 'classic+team');
assert.equal(variantOf('', false), '');
const played = (game: string, stage: number, score: number, points = 40, daysAgo = 0) => {
  const stars = starsFor(game, stage, score);
  return { t: Date.now() - daysAgo * 864e5, game, who: 'A', score, points, stage, stars, xp: sessionXp({ points, stars, stage, newBest: false }) };
};
const log = [played('slice', 1, 100), played('slice', 2, 10), played('run', 1, 5)];
assert.equal(bestStars(log, 'A', 'slice', 1), 2);
assert.equal(unlockedStage(log, 'A', 'slice'), 2); // 2 stars on stage 1 opens stage 2, but stage 2 has none yet
assert.equal(unlockedStage(log, 'A', 'run'), 1);
assert.equal(unlockedStage([...log, { ...played('run', 1, 1000), variant: 'team' }], 'A', 'run'), 1); // a team round's stars are the team variant's
assert.equal(unlockedStage([...log, { ...played('run', 1, 1000), variant: 'team' }], 'A', 'run', 'team'), 2);
assert.equal(summary([{ ...played('run', 1, 1000), variant: 'team' }], 'A').best.run, undefined); // and its score is not your solo best
assert.equal(xpOf(log, 'A'), 40 + 40 + 40 + 40 + 10); // three sessions' points, two stars, one stage-2 bonus
assert.deepEqual([levelOf(0).level, levelOf(59).level, levelOf(60).level, levelOf(240).level], [1, 1, 2, 3]);
assert.ok(badgesOf(log, 'A').includes('first') && badgesOf(log, 'A').includes('century') && badgesOf(log, 'A').includes('explorer'));
assert.ok(!badgesOf([played('slice', 1, 100, 99)], 'A').includes('century'));
assert.ok(badgesOf([played('slice', 1, 100, 100)], 'A').includes('century'));
assert.ok(!badgesOf(log.filter((s) => s.game === 'slice'), 'A').includes('explorer'));
const daily = dailyChallenges(log, 'A', {});
assert.equal(daily.length, 3);
assert.deepEqual(daily.map((c) => c.id), dailyChallenges([], 'B', {}).map((c) => c.id)); // same three for everyone, all day
assert.ok(daily[0].have === Math.min(daily[0].goal, 120));

// Streamed frames are stamped on the capture pipeline's clock. frameClock must recover each frame's capture time on
// the page clock: roughly from arrivals alone, exactly once the page's video callback has named a frame.
{
  const OFFSET = 1_559_908_897.8, clock = frameClock(), cap = (k: number) => 1000 + k * 33.3;
  // Frames 0–4: no callback yet. Delivery takes 3–8ms; frame 2 sat behind a 40ms model run.
  const rough = [5, 3, 48, 8, 4].map((delay, k) => clock.time(cap(k) + OFFSET, cap(k) + delay));
  rough.forEach((t, k) => assert.ok(k === 0 || (t >= cap(k) && t - cap(k) <= 3.01), `arrival-only estimate is late by at most the quickest delivery (${t - cap(k)})`));
  // The callback reports frames 5 and 6 (and an older one): from then on the answer is exact, even for a frame it never saw.
  [3, 5, 6].forEach((k) => clock.saw(cap(k)));
  assert.ok(Math.abs(clock.time(cap(6) + OFFSET, cap(6) + 30) - cap(6)) < 1e-6);
  assert.ok(Math.abs(clock.time(cap(9) + OFFSET, cap(9) + 6) - cap(9)) < 1e-6);
  assert.equal(frameClock().time(0, 5000), 5000); // first frame: no history, so its age reads zero
  const odd = frameClock(); odd.time(1e6, 100);
  assert.equal(odd.time(1e6 - 900, 200), 200); // a timestamp that implies a 1s-old frame is nonsense: fall back to arrival
}

// Intent: a squat that is clearly under way already counts; a slow sag, or standing up fast out of one, does not.
{
  const at = (lift: number, liftV: number) => ({ lift, liftV }) as Parameters<typeof isLow>[0];
  assert.ok(isLow(at(-0.3, -2.5)) && !isLow(at(-0.3, -0.3)) && !isLow(at(-0.1, -2.5)) && isLow(at(-0.7, 0)));
  assert.ok(isAir(at(0.15, 2.5)) && !isAir(at(0.15, 0.4)) && !isAir(at(0.05, 3)) && isAir(at(0.4, -1)));
  assert.ok(!isAir(at(-0.4, 3))); // driving up out of a squat is not a jump
}

// The public demo must offer only playable games, goals, and attainable badges.
assert.deepEqual(Object.keys(STARS).sort(), [...GAME_IDS].sort());
assert.deepEqual(readdirSync(new URL('./games/', import.meta.url)).sort(), ['run.ts', 'slice.ts']);
const shell = readFileSync(new URL('./main.tsx', import.meta.url), 'utf8');
assert.deepEqual([...shell.matchAll(/import\('\.\/games\/([^']+)\.ts'\)/g)].map((m) => m[1]).sort(), ['run', 'slice']);
const maxStars = Object.keys(STARS).length * STAGES * 3;
const completed = Object.keys(STARS).flatMap((game) => Array.from({ length: STAGES }, (_, i) => played(game, i + 1, 100000)));
assert.ok(badgesOf(completed, 'A').includes('explorer'));
for (const badge of BADGES.filter((b) => b.id.startsWith('stars'))) {
  assert.ok(Number(badge.id.slice(5)) <= maxStars);
  assert.ok(badgesOf(completed, 'A').includes(badge.id));
}
// Every day must be completable using the catalogued games, even with old game history.
for (let day = 1; day <= 366; day++) {
  const now = new Date(2026, 0, day, 12).getTime();
  const games = Object.keys(STARS).flatMap((game) => [0, 1].map(() => ({ ...played(game, 1, 100000, 100), t: now })));
  const quests = dailyChallenges([], 'A', {}, now);
  assert.equal(quests.length, 3);
  assert.ok(quests.every((q) => !q.id.includes('stars:') || Object.keys(STARS).some((g) => q.id.endsWith(`stars:${g}`))));
  assert.ok(dailyChallenges(games, 'A', {}, now).every((q) => q.done), `unreachable quest on day ${day}`);
  const legacy = [{ ...played('removed-game', 1, 100000), t: now }];
  assert.ok(dailyChallenges(legacy, 'A', {}, now).filter((q) => q.id.endsWith(':variety')).every((q) => q.have === 0));
}

// Storage recovery and isolation.
assert.deepEqual(parseDb(null).profiles, ['Player 1', 'Player 2', 'Guest']);
assert.throws(() => parseDb('{'));
assert.throws(() => parseDb(JSON.stringify({profiles: [], sessions: []})));
assert.equal(parseDb(JSON.stringify({profiles: ['A'], sessions: [at(0, 30), null, { t: 'bad' }]})).sessions.length, 1);
assert.notEqual(storageKey(false), storageKey(true));
const fakeStorage = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: (k: string) => fakeStorage.get(k) ?? null,
  setItem: (k: string, v: string) => { fakeStorage.set(k, v); },
} });
fakeStorage.set(storageKey(false), '{bad');
assert.deepEqual(load().profiles, ['Player 1', 'Player 2', 'Guest']);
assert.equal(fakeStorage.get(storageKey(false) + '.recovery'), '{bad');
assert.ok(save({ profiles: ['Practice'], sessions: [] }, true));
assert.equal(fakeStorage.get(storageKey(false)), '{bad');
assert.deepEqual(load(true).profiles, ['Practice']);
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: () => { throw Error('denied'); }, setItem: () => { throw Error('full'); },
} });
assert.doesNotThrow(() => load());
assert.equal(save({profiles: ['A'], sessions: []}), false);
const varietyDays = Array.from({ length: 366 }, (_, i) => dailyChallenges([], 'A', {}, new Date(2026, 0, i + 1, 12).getTime())).filter(q => q.some(x => x.id.endsWith(':variety')));
assert.ok(varietyDays.length > 0 && varietyDays.length < 366);
// Phase 2 validation and deterministic tracking math.
assert.deepEqual(normalizeSettings({resolution:999,fps:-1,sensitivity:"bad",adaptive:"yes"}),defaults);
assert.equal(normalizeSettings({resolution:480,adaptive:false}).adaptive,false);
assert.deepEqual(cameraConstraints({...defaults,resolution:480,fps:24}).height,{ideal:480});
assert.ok(gain("high")>gain("normal") && gain("normal")>gain("low"));
assert.equal(percentile([100,2,4,8,NaN],.5),4);
assert.equal(percentile([100,2,4,8],.95),100);
assert.equal(percentile([], .95),0);
const samples=Array.from({length:25},(_,i)=>({t:i*120,x:1,y:.3,sw:.2,hands:[[-1.3,1],[1.3,1]] as [number,number][]}));
assert.deepEqual(neutralFrom(samples),{x:1,y:.3});
assert.equal(neutralFrom(samples.slice(0,3)),null);
assert.equal(neutralFrom(samples.map((s,i)=>({...s,x:i}))),null);
assert.deepEqual(reachFrom(samples),{x:1.3,y:.8});
assert.equal(reachFrom(samples.map(s=>({...s,hands:[[.1,.1]]}))),null);
assert.equal(slowStreak(4,12,false,9000),5);
assert.equal(slowStreak(4,20,false,9000),0);
assert.equal(slowStreak(4,12,true,9000),0);
assert.equal(slowStreak(4,12,false,5000),0);
// Phase 3: gameplay presets, pause gating, stats migration and independent lives.
assert.equal(practiceRules(),null);
assert.equal(practiceRules("gentle")!.seconds,30);
assert.ok(practiceRules("gentle")!.pace<1 && practiceRules("challenge")!.pace>1);
assert.equal(gameplaySeconds(2),0);
assert.equal(gameplaySeconds(33),30);
assert.equal(roundPoints(0,50,12),0);
assert.equal(roundPoints(120,0,12),10);
assert.equal(canResume([true,false],2,false,false),false);
assert.equal(canResume([true,true],2,false,false),true);
assert.equal(canResume([],2,true,false),true);
assert.equal(canResume([true],1,false,true),false);
assert.deepEqual(startLives(3,2,true),[5]);
assert.deepEqual(startLives(3,2,false),[3,3]);
assert.deepEqual(loseLife([1,3],0,false),[0,3]);
assert.deepEqual(loseLife([5],1,true),[4]);
assert.equal(eliminated([0,3],0,false,true),true);
assert.equal(eliminated([0,3],1,false,true),false);
assert.equal(eliminated([0],0,false,false),false);
const migrated = parseDb(JSON.stringify({profiles:["A"],sessions:[{...played("run",1,50),seconds:75,notes:["5 coins"]},{...played("slice",1,10),seconds:-1,notes:[1]},played("run",1,20)]}));
assert.equal(migrated.sessions[0].seconds,75);
assert.equal(migrated.sessions[1].seconds,undefined);
assert.equal(migrated.sessions[1].notes,undefined);
assert.equal(migrated.sessions[2].seconds,undefined);
assert.equal(sessionHistory(migrated.sessions,"A","run").length,2);
assert.equal(sessionTotals(migrated.sessions).seconds,75);
assert.equal(sessionTotals(migrated.sessions).counted,1);
// Phase 4: safe fitness data migration, local-calendar reports, practice separation, timer controls.
const fnow=new Date(2026,11,28,12).getTime();
const fdata=normalizeFitness({prefs:[{who:"A",goalMinutes:-2,goalDays:8,remindMinutes:0,steps:[{kind:"slice",seconds:9999,practice:"gentle"}]}],logs:[{who:"A",t:fnow,kind:"slice",seconds:30,points:2},{who:"A",t:fnow,kind:"rest",seconds:60,points:0},{who:"A",t:fnow,kind:"warmup",seconds:45,points:0},{who:"A",t:fnow,kind:"routine",seconds:0,points:0},{who:"other",t:fnow,kind:"run",seconds:99},{who:"A",t:fnow,kind:"bad",seconds:10}]},["A"]);
assert.equal(fdata.prefs[0].goalMinutes,10);
assert.equal(fdata.prefs[0].goalDays,3);
assert.equal(fdata.prefs[0].remindMinutes,0);
assert.equal(stepSeconds(fdata.prefs[0].steps[0]),30);
assert.equal(fdata.logs.length,4);
assert.equal(normalizePrefs({steps:[]},"A").steps.length,defaultSteps().length);
assert.equal(renameFitness(fdata,"A","B")!.logs[0].who,"B");
const fr=fitnessReport([{who:"A",t:fnow,game:"run",seconds:75,points:10},{who:"A",t:fnow,game:"slice",points:1},{who:"A",t:fnow+86400000,game:"run",seconds:100,points:5},{who:"A",t:fnow,game:"bonus:x",seconds:100,points:9}],fdata,"A",7,fnow);
assert.equal(fr.play,105);
assert.equal(fr.activeDays,1);
assert.equal(fr.untimed,1);
assert.equal(fr.rest,60);
assert.equal(fr.guided,45);
assert.equal(fr.routines,1);
assert.equal(fr.points,13);
assert.equal(fr.ranked,2);
assert.equal(fr.practice,1);
assert.equal(fitnessReport([],fdata,"A",30,fnow).daily.length,30);
assert.equal(timerRemaining(2000,500,true,false),1500);
assert.equal(timerRemaining(2000,500,true,true),2000);
assert.equal(timerRemaining(2000,500,false,false),2000);
assert.equal(timerRemaining(2000,3000,true,false),0);
assert.equal(parseDb(JSON.stringify({profiles:["A"],sessions:[],fitness:fdata})).fitness!.logs.length,4);
assert.equal(parseDb(JSON.stringify({profiles:["A"],sessions:[]})).fitness,undefined);
// Phase 5: deterministic motion cues and scoring for eight original games.
assert.equal(GAME_IDS.length,10);
for(const g of MOTION_GAMES) {
 const id=g.id;
 for(let stage=1;stage<=5;stage++){
  const p=freshPlayer();let last;
  const gap=period(id,stage),length=duration();
  for(let i=0;i<Math.floor(length/gap);i++){
   const c=cueAt(id,i,stage);
   assert.deepEqual(c,cueAt(id,i,stage));
   if(last)closeCue(p,last);
   last=c;
   const input:Input={present:true,hands:[{...c.target,seen:true,speed:2},{...(c.other??c.target),seen:true,speed:2}],steer:c.target.x,low:false};
   if(id==='motionmix'){input.steer=c.action==='left'?-.65:c.action==='right'?.65:0;input.low=c.action==='duck';if(c.action==='raise')input.hands.forEach(h=>h.y=.7);}
   for(let frame=0;frame<40;frame++)stepPlayer(id,p,c,input,id==='orbitbeat'?.63:id==='signal'?.8:.5,.03,stage);
  }
  assert.ok(p.score>=starGoals(id,stage)[2],id+' stage '+stage+' max '+p.score);
  assert.equal(p.score,p.hits*10);
  assert.ok(period(id,stage,'gentle')>=period(id,stage,'challenge'));
 }
 const a=freshPlayer(),b=freshPlayer(),c=cueAt(id,1,1);
 const blank:Input={present:false,hands:[{x:0,y:0,seen:false,speed:0},{x:0,y:0,seen:false,speed:0}],steer:0,low:false};
 stepPlayer(id,a,c,blank,.8,.5,1);
 assert.equal(a.score,0);assert.equal(b.score,0);
}
const sig=cueAt('signal',0,1),ss=freshPlayer();
const input:Input={present:true,hands:[{...sig.target,seen:true,speed:1},{x:0,y:0,seen:false,speed:0}],steer:0,low:false};
stepPlayer('signal',ss,sig,input,.1,.1,1);stepPlayer('signal',ss,sig,input,.8,.3,1);
assert.equal(ss.score,0);assert.equal(ss.misses,1);
const allFitness=normalizeFitness({logs:MOTION_GAMES.map(g=>({who:'A',t:fnow,kind:g.id,seconds:30,points:1}))},['A']);
assert.equal(fitnessReport([],allFitness,'A',7,fnow).play,240);
assert.equal(allFitness.logs.length,8);
console.log('ok');


// Phase 6: catalog filters and storage isolation.
const library=[{id:'run' as const,name:'Run',blurb:'Lean and jump',maxPlayers:1},...MOTION_GAMES.map(g=>({...g,maxPlayers:2}))];
assert.equal(new Set(Object.keys(GAME_CATEGORY)).size,GAME_IDS.length);
for(const id of GAME_IDS)assert.ok(CATEGORIES.includes(GAME_CATEGORY[id]));
assert.deepEqual(parseFavorites('["beacon","beacon","bad",null,"run"]'),['beacon','run']);
assert.deepEqual(parseFavorites('invalid'),[]);
assert.deepEqual(parseFavorites('{}'),[]);
assert.notEqual(favoriteKey(false),favoriteKey(true));
assert.deepEqual(filterLibrary(library,1,'  ECHO  grid ','All',[]).map(g=>g.id),['echo']);
assert.deepEqual(filterLibrary(library,1,'','Favorites',['run','beacon']).map(g=>g.id),['run','beacon']);
assert.deepEqual(filterLibrary(library,2,'','Favorites',['run','beacon']).map(g=>g.id),['beacon']);
assert.equal(filterLibrary(library,1,'impossible','All',[]).length,0);
assert.deepEqual(filterLibrary(library,1,'','Memory',[]).map(g=>g.id),['echo']);
console.log('library filters ok');
assert.equal(menuDwell(true,false,false,10000,4000),false);
assert.equal(menuDwell(true,true,false,10000,4000),false);
assert.equal(menuDwell(false,false,false,0,4000),true);
assert.equal(menuDwell(false,true,false,4001,4000),true);
assert.equal(menuDwell(false,true,true,10000,4000),false);

// Phase 7: strict, isolated data exchange, profile operations and fail-closed storage.
const dn=new Date(2026,5,10,12).getTime(),db7:Db={profiles:['A','B'],sessions:[
 {who:'A',game:'run',t:dn-3600000,score:500,points:10,stage:1,stars:1,seconds:50,xp:40},
 {who:'A',game:'run',t:dn,score:900,points:20,stage:1,stars:2,seconds:60,xp:70,notes:['=HYPERLINK("bad")']},
 {who:'A',game:'run',t:dn,score:300,points:8,stage:2,variant:'team'},
 {who:'A',game:'bonus:2026-06-10:pts60',t:dn,score:0,points:0,xp:40},
 {who:'B',game:'slice',t:dn,score:-5,points:1,seconds:30}
],fitness:normalizeFitness({logs:[{who:'A',kind:'run',t:dn,seconds:30,points:3},{who:'B',kind:'rest',t:dn,seconds:10,points:0}]},['A','B'])};
const backup7=makeBackup(db7,false,dn);
assert.deepEqual(readBackup(backup7,false).db,db7);
assert.throws(()=>readBackup(backup7,true),/other play mode/);
assert.throws(()=>readBackup(backup7.replace('"version": 1','"version": 99'),false),/version/);
assert.throws(()=>readBackup(JSON.stringify(db7),false),/Unversioned/);
assert.deepEqual(readBackup(JSON.stringify(db7),false,true).db,db7);
assert.throws(()=>readBackup('{bad',false),/valid JSON/);
assert.throws(()=>readBackup(' '.repeat(MAX_BACKUP_BYTES+1),false),/larger/);
const badBackup=(data:unknown)=>JSON.stringify({...JSON.parse(backup7),data});
assert.throws(()=>readBackup(badBackup({...db7,profiles:['A','A']}),false),/duplicate/);
assert.throws(()=>readBackup(badBackup({...db7,sessions:[{...db7.sessions[0],who:'Unknown'}]}),false),/Invalid session/);
assert.throws(()=>readBackup(badBackup({...db7,sessions:[{...db7.sessions[0],game:'__proto__'}]}),false),/Invalid session/);
assert.throws(()=>readBackup(badBackup({...db7,sessions:[{...db7.sessions[0],stage:6}]}),false),/Invalid session/);
assert.throws(()=>readBackup(badBackup({...db7,fitness:{...db7.fitness,logs:[{who:'A',kind:'unknown',t:dn,seconds:30,points:3}]}}),false),/Invalid fitness log/);
assert.throws(()=>readBackup(badBackup({...db7,fitness:{...db7.fitness,prefs:[{...db7.fitness!.prefs[0],steps:[]}]}}),false),/Empty workout/);
assert.equal(addProfile(db7,'  C  ').profiles.at(-1),'C');
assert.throws(()=>addProfile(db7,'a'),/already exists/);
assert.throws(()=>addProfile(db7,'\u0001'),/name/);
const renamed7=renameProfile(db7,'A','Vinod');
assert.equal(renamed7.sessions.filter(s=>s.who==='Vinod').length,4);
assert.equal(renamed7.fitness!.logs[0].who,'Vinod');
assert.equal(renamed7.fitness!.prefs[0].who,'Vinod');
const removed7=removeProfile(db7,'A');
assert.deepEqual(removed7.profiles,['B']);assert.equal(removed7.sessions.length,1);assert.equal(removed7.fitness!.logs.length,1);
assert.throws(()=>removeProfile(removed7,'B'),/at least one/);
assert.equal(resetHistory(db7,'A').sessions.length,1);
assert.equal(resetHistory(db7).sessions.length,0);
assert.equal(resetHistory(db7).fitness!.prefs.length,2);
assert.equal(resetHistory(db7).fitness!.logs.length,0);
assert.equal(resetAll().profiles.length,3);
assert.deepEqual(dataCounts(db7),{profiles:2,rounds:4,logs:2});
assert.equal(csvCell('  =1+1'),'"\'  =1+1"');
assert.equal(csvCell('x,"y"'),'"x,""y"""');
assert.equal(csvCell(-5),'"-5"');
assert.ok(!rankedCsv(db7).includes('bonus:'));assert.ok(rankedCsv(db7,'A').includes("'=HYPERLINK"));assert.ok(!rankedCsv(db7,'A').includes('"B"'));
assert.ok(fitnessCsv(db7).includes('"practice"'));assert.ok(fitnessCsv(db7).includes('"ranked"'));assert.ok(fitnessCsv(db7).includes('"timer_or_routine"'));
const pr7=performanceReport(db7,'A','run',7,dn);
assert.equal(pr7.rounds,3);assert.equal(pr7.points,38);assert.equal(pr7.seconds,110);assert.equal(pr7.untimed,1);
assert.equal(pr7.records.length,2);assert.equal(pr7.records[0].best,900);assert.equal(pr7.records[0].latest-pr7.records[0].first,400);
assert.equal(pr7.daily.length,7);assert.equal(pr7.daily.at(-1)!.points,38);
const storage7=new Map<string,string>();let failKey='';
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(k:string)=>storage7.get(k)??null,setItem:(k:string,v:string)=>{if(k===failKey)throw Error('quota');storage7.set(k,v);}}});
storage7.set(storageKey(false),JSON.stringify(db7));storage7.set(storageKey(true),JSON.stringify({profiles:['Sim'],sessions:[]}));
const old7=load(false);
assert.ok(replaceDb(renamed7,old7,false));
assert.deepEqual(JSON.parse(savedCopy(false,'previous')!),db7);
assert.equal(JSON.parse(storage7.get(storageKey(true))!).profiles[0],'Sim');
const before7=storage7.get(storageKey(false));
failKey=storageKey(false)+'.previous';
assert.equal(replaceDb(db7,renamed7,false),false);assert.equal(storage7.get(storageKey(false)),before7);
failKey=storageKey(false);
assert.equal(replaceDb(db7,renamed7,false),false);assert.equal(storage7.get(storageKey(false)),before7);
failKey='';storage7.set(storageKey(false),JSON.stringify(db7));
assert.equal(replaceDb(renamed7,db7,false),false);
assert.equal(save(renamed7,false),false);assert.equal(storage7.get(storageKey(false)),JSON.stringify(db7));
storage7.set(storageKey(false),'{bad');load(false);
assert.equal(savedCopy(false,'recovery'),'{bad');assert.ok(replaceDb(db7,resetAll(),false));assert.equal(savedCopy(false,'previous'),'{bad');
console.log('data backup, profile, reports, CSV and replacement tests ok');

// Phase 8: adaptive practice, accurate cue metrics, local competitions, and save compatibility.
assert.equal(practiceOptions('beacon',undefined,{seconds:20,adaptive:true},true),undefined);
assert.equal(practiceOptions('run','gentle',{seconds:90,adaptive:true},true),undefined);
assert.deepEqual(practiceOptions('beacon','gentle',{seconds:20,adaptive:true,guided:true},true),{seconds:20,adaptive:true,guided:true});
assert.deepEqual(practiceOptions('echo','standard',{seconds:999,adaptive:true},false),{seconds:45,adaptive:false,guided:false});
assert.equal(duration(),60);
assert.equal(duration('gentle'),30);
const goodNotes=['12 cues completed','1 missed','Best streak 12'];
assert.deepEqual(metricsFromNotes('beacon',goodNotes),{hits:12,misses:1,bestStreak:12});
assert.equal(accuracy(metricsFromNotes('beacon',goodNotes)!),92);
assert.equal(metricsFromNotes('run',goodNotes),undefined);
assert.equal(metricsFromNotes('beacon',['1 cues completed','0 missed','Best streak 2']),undefined);
assert.equal(accuracy({hits:0,misses:0,bestStreak:0}),null);
assert.equal(validMetrics({hits:-1,misses:1,bestStreak:0}),undefined);
let adapt8=freshAdapt();
for(let i=0;i<3;i++)adapt8=observeCue(adapt8,true);
assert.equal(adapt8.level,0);
adapt8=observeCue(adapt8,true);
assert.equal(adapt8.level,1);
for(let i=0;i<40;i++)adapt8=observeCue(adapt8,true);
assert.equal(adapt8.level,2);
for(let i=0;i<40;i++)adapt8=observeCue(adapt8,false);
assert.equal(adapt8.level,-2);
assert.ok(adaptiveFactors(-2).radius>1&&adaptiveFactors(-2).pace<1);
assert.ok(adaptiveFactors(2).radius<1&&adaptiveFactors(2).pace>1);
assert.deepEqual(adaptiveFactors(0),{radius:1,pace:1});
const now8=new Date(2026,11,28,12).getTime(),day8=competition('daily',now8),week8=competition('weekly',now8);
assert.equal(new Date(week8.start).getDay(),1);
assert.equal(competition('daily',now8+3600000).game,day8.game);
const compRows=[{who:'A',game:day8.game,stage:1,score:100,t:now8,seconds:60},{who:'A',game:day8.game,stage:1,score:80,t:now8,seconds:60},{who:'B',game:day8.game,stage:1,score:100,t:now8,seconds:60},{who:'C',game:day8.game,stage:1,score:50,t:now8,seconds:60},{who:'C',game:day8.game,stage:2,score:999,t:now8,seconds:60},{who:'C',game:day8.game,stage:1,variant:'team',score:999,t:now8,seconds:60},{who:'C',game:day8.game,stage:1,score:999,t:day8.start-1,seconds:60},{who:'C',game:day8.game,stage:1,score:999,t:now8+1000,seconds:60},{who:'C',game:day8.game,stage:1,score:999,t:now8,seconds:30}];
assert.deepEqual(leaderboard(compRows,['A','B','C'],day8,now8),[{who:'A',score:100,rank:1},{who:'B',score:100,rank:1},{who:'C',score:50,rank:3}]);
assert.equal(recommend([],'A','memory').game,'echo');
assert.equal(recommend([],'A','memory').practice,'gentle');
const metricRows=[{who:'A',game:'echo',t:now8,notes:goodNotes},{who:'A',kind:'echo',t:now8+1,metrics:{hits:1,misses:3,bestStreak:1}}];
assert.equal(skillSummary(metricRows,'A','echo').accuracy,76);
assert.equal(skillSummary(metricRows,'B','echo').accuracy,null);
assert.equal(recommend(metricRows,'A','memory').practice,'standard');
const db8:Db={profiles:['A'],sessions:[{who:'A',game:'beacon',t:now8,score:120,points:4,notes:goodNotes}],fitness:normalizeFitness({logs:[{who:'A',kind:'beacon',t:now8,seconds:20,points:4,metrics:{hits:3,misses:1,bestStreak:2}}]},['A'])};
assert.deepEqual(readBackup(makeBackup(db8,false),false).db,db8);
assert.equal(db8.fitness!.logs[0].metrics?.hits,3);
assert.ok(rankedCsv(db8).includes('"92"'));
assert.ok(fitnessCsv(db8).includes('"75"'));
const broken8=JSON.parse(makeBackup(db8,false));broken8.data.fitness.logs[0].metrics.bestStreak=999;
assert.throws(()=>readBackup(JSON.stringify(broken8),false),/Invalid cue metrics/);
assert.ok(badgesOf(db8.sessions,'A').includes('cue-precision'));
assert.ok(badgesOf(db8.sessions,'A').includes('cue-streak'));
assert.ok(!badgesOf([], 'A').includes('cue-streak'));
console.log('advanced practice, metrics, cups and badges ok');

// Phase 9: compatibility, actionable errors, and late resource disposal.
const {cameraError,freshVideoFrame,bounded}=await import('./device.ts');
assert.match(cameraError(new DOMException('blocked','NotAllowedError')), /permission denied/i);
assert.match(cameraError(new DOMException('busy','NotReadableError')), /busy/i);
assert.match(cameraError(new DOMException('absent','NotFoundError')), /No camera/i);
assert.match(cameraError(new DOMException('bad','OverconstrainedError')), /unsupported/i);
assert.equal(freshVideoFrame(1,1,4),false);
assert.equal(freshVideoFrame(1,2,1),false);
assert.equal(freshVideoFrame(1,2,2),true);
assert.equal(freshVideoFrame(1,NaN,4),false);
assert.equal(await bounded(Promise.resolve(9),100),9);
let release!: (v:number)=>void, disposed=0;
await assert.rejects(bounded(new Promise<number>(r=>{release=r;}),5,v=>disposed=v),{name:'TimeoutError'});
release(7);await Promise.resolve();assert.equal(disposed,7);
console.log('device readiness, camera error mapping, frame fallback and startup timeout ok');
