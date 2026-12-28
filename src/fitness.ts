import { validMetrics, type Metrics, isMotion } from './advanced.ts';
import { GAME_NAMES, isGameId, type GameId } from './game-catalog.ts';
import { PRACTICE, type Practice } from './gameplay.ts';
export type StepKind = 'warmup'|GameId|'rest'|'cooldown';
export type WorkoutStep = { kind: StepKind; seconds: number; practice: Practice };
export type FitnessPrefs = { who:string; goalMinutes:number; goalDays:number; remindMinutes:number; steps:WorkoutStep[] };
export type FitnessLog = { who:string; t:number; kind:StepKind|'routine'; seconds:number; points:number; metrics?:Metrics };
export type FitnessData = { prefs:FitnessPrefs[]; logs:FitnessLog[] };
export const STEP_LABEL:Record<StepKind,string> = {warmup:'Warm-up',...GAME_NAMES,rest:'Recovery break',cooldown:'Cool-down'};
export const newStep=(kind:StepKind):WorkoutStep=>({kind,seconds:kind==='rest'?30:60,practice:'gentle'});
export const defaultSteps=()=>[newStep('warmup'),newStep('slice'),newStep('rest'),newStep('slice'),newStep('cooldown')];
export const isGame=(s:WorkoutStep)=>isGameId(s.kind);
export const stepSeconds=(s:WorkoutStep)=>isGame(s)?PRACTICE[s.practice].seconds:s.seconds;
export const defaultPrefs=(who:string):FitnessPrefs=>({who,goalMinutes:10,goalDays:3,remindMinutes:10,steps:defaultSteps()});
const allowedKinds=Object.keys(STEP_LABEL);
const integer=(v:unknown,min:number,max:number,fallback:number)=>typeof v==='number'&&Number.isInteger(v)&&v>=min&&v<=max?v:fallback;
const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'?v as Record<string,unknown>:{};
export function normalizeStep(v:unknown):WorkoutStep|null {
 const s=obj(v); if(!allowedKinds.includes(s.kind as string))return null;
 return {kind:s.kind as StepKind,seconds:integer(s.seconds,10,600,60),practice:typeof s.practice==='string'&&Object.hasOwn(PRACTICE,s.practice)?s.practice as Practice:'gentle'};
}
export function normalizePrefs(v:unknown,who:string):FitnessPrefs {
 const p=obj(v),steps=Array.isArray(p.steps)?p.steps.slice(0,12).map(normalizeStep).filter((s):s is WorkoutStep=>!!s):[];
 return {who,goalMinutes:integer(p.goalMinutes,1,180,10),goalDays:integer(p.goalDays,1,7,3),remindMinutes:integer(p.remindMinutes,0,60,10),steps:steps.length?steps:defaultSteps()};
}
export function normalizeFitness(v:unknown,profiles:string[]):FitnessData {
 const d=obj(v),prefs=Array.isArray(d.prefs)?d.prefs:[],logs=Array.isArray(d.logs)?d.logs:[];
 return {prefs:profiles.map(who=>normalizePrefs(prefs.find(p=>obj(p).who===who),who)),logs:logs.flatMap(raw=>{
   const p=obj(raw);
   if(typeof p.who!=='string'||!profiles.includes(p.who)||!(allowedKinds.includes(p.kind as string)||p.kind==='routine')||typeof p.t!=='number'||!Number.isFinite(p.t)||p.t<0||typeof p.seconds!=='number'||!Number.isFinite(p.seconds)||p.seconds<0||p.seconds>86400)return [];
   const metrics=isMotion(String(p.kind))?validMetrics(p.metrics):undefined;
   return [{who:p.who,kind:p.kind as FitnessLog['kind'],t:p.t,seconds:Math.round(p.seconds),points:integer(p.points,0,1e7,0),...(metrics?{metrics}:{})}];
 })};
}
export const prefsFor=(data:FitnessData|undefined,who:string)=>data?.prefs.find(p=>p.who===who)??defaultPrefs(who);
export function renameFitness(data:FitnessData|undefined,old:string,next:string):FitnessData|undefined {
 return data&&{prefs:data.prefs.map(p=>p.who===old?{...p,who:next}:p),logs:data.logs.map(l=>l.who===old?{...l,who:next}:l)};
}
export type RankedRow={who:string;t:number;game:string;seconds?:number;points:number};
export function fitnessReport(ranked:RankedRow[],data:FitnessData|undefined,who:string,days:number,now=Date.now()) {
 const start=new Date(now);start.setHours(0,0,0,0);start.setDate(start.getDate()-(days-1));
 const dates=Array.from({length:days},(_,i)=>{const d=new Date(start);d.setDate(d.getDate()+i);return d;});
 const daily=dates.map(d=>{
  const end=new Date(d);end.setDate(end.getDate()+1);const inside=(t:number)=>t>=+d&&t<+end&&t<=now;
  const r=ranked.filter(s=>s.who===who&&isGameId(s.game)&&inside(s.t)),p=(data?.logs??[]).filter(s=>s.who===who&&inside(s.t));
  const practice=p.filter(s=>isGameId(s.kind));
  return {date:d.toLocaleDateString(undefined,{month:'short',day:'numeric'}),play:r.reduce((n,s)=>n+(s.seconds??0),0)+practice.reduce((n,s)=>n+s.seconds,0),practice:practice.length,ranked:r.length,untimed:r.filter(s=>s.seconds===undefined).length,points:r.reduce((n,s)=>n+s.points,0)+practice.reduce((n,s)=>n+s.points,0),guided:p.filter(s=>s.kind==='warmup'||s.kind==='cooldown').reduce((n,s)=>n+s.seconds,0),rest:p.filter(s=>s.kind==='rest').reduce((n,s)=>n+s.seconds,0),routines:p.filter(s=>s.kind==='routine').length};
 });
 return {daily,play:daily.reduce((n,d)=>n+d.play,0),activeDays:daily.filter(d=>d.play>0).length,ranked:daily.reduce((n,d)=>n+d.ranked,0),practice:daily.reduce((n,d)=>n+d.practice,0),untimed:daily.reduce((n,d)=>n+d.untimed,0),guided:daily.reduce((n,d)=>n+d.guided,0),rest:daily.reduce((n,d)=>n+d.rest,0),routines:daily.reduce((n,d)=>n+d.routines,0),points:daily.reduce((n,d)=>n+d.points,0)};
}
export const timerRemaining=(left:number,elapsed:number,active:boolean,hidden:boolean)=>active&&!hidden?Math.max(0,left-Math.max(0,elapsed)):left;
