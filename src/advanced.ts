// Phase 8. Practice options never modify ranked rules.
import { MOTION_GAMES, type MotionId, type GameId } from './game-catalog.ts';
import { PRACTICE, type Practice } from './gameplay.ts';
export const DURATIONS=[20,30,45,60,90] as const;
export type PracticeOptions={seconds?:number;adaptive?:boolean;guided?:boolean};
export const isMotion=(id:string):id is MotionId=>MOTION_GAMES.some(g=>g.id===id);
export function practiceOptions(game:GameId,practice:Practice|undefined,options:PracticeOptions|undefined,solo:boolean):PracticeOptions|undefined{
 if(!practice||!isMotion(game))return undefined;
 const seconds=DURATIONS.find(x=>x===options?.seconds)??PRACTICE[practice].seconds;
 return {seconds,adaptive:solo&&options?.adaptive===true,guided:options?.guided===true};
}
export type Metrics={hits:number;misses:number;bestStreak:number};
export function validMetrics(v:unknown):Metrics|undefined{
 if(!v||typeof v!=='object')return undefined;
 const m=v as Record<string,unknown>, valid=(x:unknown):x is number=>typeof x==='number'&&Number.isInteger(x)&&x>=0&&x<=10000;
 if(!valid(m.hits)||!valid(m.misses)||!valid(m.bestStreak)||m.bestStreak>m.hits)return undefined;
 return {hits:m.hits,misses:m.misses,bestStreak:m.bestStreak};
}
export const accuracy=(m:Metrics)=>m.hits+m.misses?Math.round(100*m.hits/(m.hits+m.misses)):null;
export function metricsFromNotes(game:string,notes?:string[]):Metrics|undefined{
 if(!isMotion(game)||!notes)return undefined;
 const get=(r:RegExp)=>Number(notes.find(n=>r.test(n))?.match(r)?.[1]??NaN);
 return validMetrics({hits:get(/^(\d+) cues completed$/),misses:get(/^(\d+) missed$/),bestStreak:get(/^Best streak (\d+)$/)});
}
export type Adapt={level:number;recent:boolean[]};
export const freshAdapt=():Adapt=>({level:0,recent:[]});
export function observeCue(a:Adapt,hit:boolean):Adapt{
 const recent=[...a.recent,hit].slice(-4);
 if(recent.length<4)return {...a,recent};
 const hits=recent.filter(Boolean).length;
 // Adjust at most once per four scored cues. No change during a visible cue.
 const level=Math.max(-2,Math.min(2,a.level+(hits===4?1:hits<=1?-1:0)));
 return {level,recent:[]};
}
export const adaptiveFactors=(level:number)=>({radius:1-Math.max(-2,Math.min(2,level))*.10,pace:1+Math.max(-2,Math.min(2,level))*.08});
export const adaptLabel=(level:number)=>level<0?'More support':level>0?'More challenge':'Balanced';
type MetricRow={who:string;t:number;game?:string;kind?:string;notes?:string[];metrics?:Metrics};
export function skillSummary(rows:MetricRow[],who:string,game:string){
 const recent=rows.filter(r=>r.who===who&&(r.game??r.kind)===game).sort((a,b)=>b.t-a.t).map(r=>validMetrics(r.metrics)??metricsFromNotes(game,r.notes)).filter((m):m is Metrics=>!!m).slice(0,5);
 const totals=recent.reduce((a,m)=>({hits:a.hits+m.hits,misses:a.misses+m.misses,bestStreak:Math.max(a.bestStreak,m.bestStreak)}),{hits:0,misses:0,bestStreak:0});
 return {rounds:recent.length,...totals,accuracy:accuracy(totals)};
}
export function recommend(rows:MetricRow[],who:string,focus:'variety'|'reach'|'balance'|'memory'|'timing'){
 const choices:Record<typeof focus,MotionId[]>={variety:MOTION_GAMES.map(g=>g.id),reach:['beacon','pulsepads','twintrace'],balance:['levelline','motionmix'],memory:['echo'],timing:['orbitbeat','signal']};
 const candidates=choices[focus].map(game=>({game,...skillSummary(rows,who,game)})).sort((a,b)=>(a.rounds?1:0)-(b.rounds?1:0)||(a.accuracy??0)-(b.accuracy??0));
 const c=candidates[0],practice:Practice=c.accuracy===null||c.accuracy<65?'gentle':c.accuracy>=85?'challenge':'standard';
 return {...c,practice,seconds:practice==='gentle'?30:45,reason:c.accuracy!==null?('Recent measured cue accuracy: '+c.accuracy+'% across '+c.rounds+' round(s).'):'Try a guided starting drill; no measured cue history yet.'};
}
const localDay=(t:number)=>{const d=new Date(t);d.setHours(0,0,0,0);return d;};
export function competition(kind:'daily'|'weekly',now=Date.now()){
 const start=localDay(now);if(kind==='weekly')start.setDate(start.getDate()-(start.getDay()+6)%7);
 const end=new Date(start);end.setDate(end.getDate()+(kind==='daily'?1:7));
 const calendar=Math.floor(Date.UTC(start.getFullYear(),start.getMonth(),start.getDate())/86400000);
 const index=kind==='daily'?calendar:Math.floor(calendar/7)+3;
 const game=MOTION_GAMES[((index%MOTION_GAMES.length)+MOTION_GAMES.length)%MOTION_GAMES.length].id;
 return {kind,game,start:+start,end:+end};
}
type Ranked={who:string;game:string;stage?:number;variant?:string;score:number;t:number;seconds?:number};
export function leaderboard(rows:Ranked[],profiles:string[],event:ReturnType<typeof competition>,now=Date.now()){
 const best=new Map<string,number>();
 for(const s of rows)if(profiles.includes(s.who)&&s.game===event.game&&(s.stage??1)===1&&!s.variant&&s.seconds===60&&s.t>=event.start&&s.t<event.end&&s.t<=now)best.set(s.who,Math.max(best.get(s.who)??-Infinity,s.score));
 const ordered=[...best].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
 return ordered.map(([who,score])=>({who,score,rank:ordered.findIndex(x=>x[1]===score)+1}));
}
