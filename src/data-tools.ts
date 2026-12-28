import { isMotion, validMetrics, metricsFromNotes, accuracy } from './advanced.ts';
import { isGameId, GAME_NAMES } from './game-catalog.ts';
import { normalizeFitness, renameFitness, STEP_LABEL, type FitnessData } from './fitness.ts';
import { defaults, type Db, type Session } from './stats.ts';

export const MAX_BACKUP_BYTES=5*1024*1024;
const MAX_ROWS=50000, MAX_PROFILES=50;
const object=(x:unknown):Record<string,unknown>=>{
  if(!x||typeof x!=='object'||Array.isArray(x))throw Error('Expected an object.');
  return x as Record<string,unknown>;
};
const validTime=(x:unknown):x is number=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=8640000000000000;
const finite=(x:unknown,min:number,max:number):x is number=>typeof x==='number'&&Number.isFinite(x)&&x>=min&&x<=max;
const whole=(x:unknown,min:number,max:number)=>finite(x,min,max)&&Number.isInteger(x);
const nameOK=(v:unknown):v is string=>typeof v==='string'&&v.trim().length>0&&v.length<=80&&!/[\x00-\x1f\x7f]/.test(v);
const textOK=(v:unknown,max:number):v is string=>typeof v==='string'&&v.length<=max;
const allowedGame=(v:unknown):v is string=>typeof v==='string'&&v.length<=128&&/^[a-zA-Z0-9][a-zA-Z0-9:_+.-]*$/.test(v)&&!['prototype','constructor','__proto__'].includes(v);
const arrays=(v:unknown,max:number)=>{if(!Array.isArray(v)||v.length>max)throw Error('Invalid or oversized list.');return v as unknown[];};
function validateData(raw:unknown):Db {
 const d=object(raw), profiles=arrays(d.profiles,MAX_PROFILES);
 if(!profiles.length||!profiles.every(nameOK)||new Set(profiles).size!==profiles.length)throw Error('Invalid or duplicate player names.');
 const names=profiles as string[];
 const sessions=arrays(d.sessions,MAX_ROWS).map((v,i):Session=>{
  const s=object(v), fail=()=>{throw Error('Invalid session at row '+(i+1)+'.');};
  if(!validTime(s.t)||!allowedGame(s.game)||typeof s.who!=='string'||!names.includes(s.who)||!finite(s.score,-1e9,1e9)||!finite(s.points,0,1e9))return fail();
  if(s.stage!==undefined&&!whole(s.stage,1,5)||s.stars!==undefined&&!whole(s.stars,0,3)||s.xp!==undefined&&!finite(s.xp,0,1e9)||s.variant!==undefined&&!textOK(s.variant,80)||s.seconds!==undefined&&!finite(s.seconds,0,86400))return fail();
  if(s.notes!==undefined&&(!Array.isArray(s.notes)||s.notes.length>8||!s.notes.every(v=>textOK(v,120))))return fail();
  // Keep only known fields. Unknown historical game IDs remain available in export.
  return {t:s.t,game:s.game,who:s.who,score:s.score,points:s.points,...(s.stage!==undefined?{stage:s.stage as number}:{}),...(s.stars!==undefined?{stars:s.stars as number}:{}),...(s.xp!==undefined?{xp:s.xp as number}:{}),...(s.variant!==undefined?{variant:s.variant as string}:{}),...(s.seconds!==undefined?{seconds:s.seconds as number}:{}),...(s.notes!==undefined?{notes:s.notes as string[]}:{})};
 });
 let fitness:FitnessData|undefined;
 if(d.fitness!==undefined){
   const f=object(d.fitness),prefs=arrays(f.prefs,MAX_PROFILES),logs=arrays(f.logs,MAX_ROWS);
   const seen=new Set<string>();
   for(const [i,v] of prefs.entries()){
    const p=object(v);
    if(typeof p.who!=='string'||!names.includes(p.who)||seen.has(p.who)||!whole(p.goalMinutes,1,180)||!whole(p.goalDays,1,7)||!whole(p.remindMinutes,0,60))throw Error('Invalid fitness preferences at row '+(i+1)+'.');
    seen.add(p.who);
    const steps=arrays(p.steps,12);if(!steps.length)throw Error('Empty workout routine.');
    for(const v of steps){const s=object(v);if(typeof s.kind!=='string'||!Object.hasOwn(STEP_LABEL,s.kind)||!whole(s.seconds,10,600)||(typeof s.practice!=='string'||!['gentle','standard','challenge'].includes(s.practice)))throw Error('Invalid workout step.');}
   }
   for(const [i,v] of logs.entries()){
     const l=object(v);
     if(typeof l.who!=='string'||!names.includes(l.who)||typeof l.kind!=='string'||!(Object.hasOwn(STEP_LABEL,l.kind)||l.kind==='routine')||!validTime(l.t)||!whole(l.seconds,0,86400)||!whole(l.points,0,1e7))throw Error('Invalid fitness log at row '+(i+1)+'.');
     if(l.metrics!==undefined&&(!isMotion(String(l.kind))||!validMetrics(l.metrics)))throw Error('Invalid cue metrics at fitness row '+(i+1)+'.');
   }
   fitness=normalizeFitness({prefs,logs},names);
 }
 return {profiles:names,sessions,...(fitness?{fitness}:{})};
}
export function makeBackup(db:Db,simulation:boolean,now=Date.now()):string{
 return JSON.stringify({format:'romp-backup',version:1,scope:simulation?'simulation':'camera',exportedAt:new Date(now).toISOString(),data:db},null,2);
}
export type RestorePreview={db:Db;scope:'camera'|'simulation'|'legacy';exportedAt?:string};
export function readBackup(raw:string,simulation:boolean,allowLocalRaw=false):RestorePreview{
 if(new TextEncoder().encode(raw).byteLength>MAX_BACKUP_BYTES)throw Error('Backup is larger than 5 MB.');
 let parsed:unknown;try{parsed=JSON.parse(raw);}catch{throw Error('This is not valid JSON.');}
 const b=object(parsed);
 if(b.format!=='romp-backup'){
  if(!allowLocalRaw)throw Error('Select a Romp backup file. Unversioned files cannot be imported across devices.');
  return {db:validateData(b),scope:'legacy'};
 }
 if(b.version!==1)throw Error('This backup version is not supported.');
 if(b.scope!==(simulation?'simulation':'camera'))throw Error('Backup belongs to the other play mode. Switch modes before restoring.');
 if(typeof b.exportedAt!=='string'||!Number.isFinite(Date.parse(b.exportedAt)))throw Error('Invalid backup date.');
 return {db:validateData(b.data),scope:b.scope as RestorePreview['scope'],exportedAt:b.exportedAt};
}
export function validProfileName(name:string,profiles:string[],except?:string):string {
 const next=name.trim();
 if(!nameOK(next))throw Error('Use a player name from 1 to 80 characters without control characters.');
 if(profiles.some(p=>p!==except&&p.trim().toLowerCase()===next.toLowerCase()))throw Error('A player with that name already exists.');
 return next;
}
export function addProfile(db:Db,name:string):Db {
 if(db.profiles.length>=MAX_PROFILES)throw Error('Up to 50 profiles are supported.');
 const next=validProfileName(name,db.profiles),profiles=[...db.profiles,next];
 return {...db,profiles,...(db.fitness?{fitness:normalizeFitness(db.fitness,profiles)}:{})};
}
export function renameProfile(db:Db,old:string,name:string):Db {
 if(!db.profiles.includes(old))throw Error('Player not found.');
 const next=validProfileName(name,db.profiles,old);
 return {...db,profiles:db.profiles.map(p=>p===old?next:p),sessions:db.sessions.map(s=>s.who===old?{...s,who:next}:s),fitness:renameFitness(db.fitness,old,next)};
}
export function removeProfile(db:Db,who:string):Db {
 if(!db.profiles.includes(who)||db.profiles.length<=1)throw Error('Keep at least one player profile.');
 return {...db,profiles:db.profiles.filter(p=>p!==who),sessions:db.sessions.filter(s=>s.who!==who),fitness:db.fitness&&{prefs:db.fitness.prefs.filter(p=>p.who!==who),logs:db.fitness.logs.filter(l=>l.who!==who)}};
}
export function resetHistory(db:Db,who?:string):Db {
 if(who&&!db.profiles.includes(who))throw Error('Player not found.');
 return {...db,sessions:who?db.sessions.filter(s=>s.who!==who):[],fitness:db.fitness&&{prefs:db.fitness.prefs,logs:who?db.fitness.logs.filter(l=>l.who!==who):[]}};
}
export const resetAll=()=>defaults();
export const dataCounts=(db:Db)=>({profiles:db.profiles.length,rounds:db.sessions.filter(s=>!s.game.startsWith('bonus:')).length,logs:db.fitness?.logs.length??0});
// Quote every field and neutralize spreadsheet formulas, including leading whitespace/control characters.
export const csvCell=(v:unknown)=>{
 const s=v===undefined||v===null?'':String(v);
 const safe=typeof v==='string'&&(/^[\s\u0000-\u001f]*[=+@-]/.test(s)||/^[\t\r\n]/.test(s))?"'"+s:s;
 return '"'+safe.replaceAll('"','""')+'"';
};
const iso=(t:number)=>validTime(t)?new Date(t).toISOString():'';
const csv=(rows:unknown[][])=>rows.map(r=>r.map(csvCell).join(',')).join('\r\n')+'\r\n';
const metricCells=(m:ReturnType<typeof validMetrics>)=>[m?.hits,m?.misses,m?accuracy(m):undefined,m?.bestStreak];
export const rankedCsv=(db:Db,who='')=>csv([['date_utc','player','game','variant','stage','score','stars','activity_points','xp','measured_seconds','notes','cues_hit','cues_missed','accuracy_percent','best_streak'],...db.sessions.filter(s=>!s.game.startsWith('bonus:')&&(!who||s.who===who)).map(s=>[iso(s.t),s.who,s.game,s.variant??'',s.stage??1,s.score,s.stars,s.points,s.xp,s.seconds,s.notes?.join(' | '),...metricCells(metricsFromNotes(s.game,s.notes))])]);
export const fitnessCsv=(db:Db,who='')=>csv([['date_utc','player','activity','type','seconds','activity_points','cues_hit','cues_missed','accuracy_percent','best_streak'],...db.sessions.filter(s=>isGameId(s.game)&&(!who||s.who===who)).map(s=>[iso(s.t),s.who,s.game,'ranked',s.seconds,s.points,...metricCells(metricsFromNotes(s.game,s.notes))]),...(db.fitness?.logs??[]).filter(l=>!who||l.who===who).map(l=>[iso(l.t),l.who,l.kind,isGameId(l.kind)?'practice':'timer_or_routine',l.seconds,l.points,...metricCells(l.metrics)])]);

export function performanceReport(db:Db,who:string,game:string,days:number,now=Date.now()){
 days=Math.max(1,Math.min(90,Math.trunc(days)||30));
 const start=new Date(now);start.setHours(0,0,0,0);start.setDate(start.getDate()-Math.max(1,days)+1);
 const rounds=db.sessions.filter(s=>s.who===who&&isGameId(s.game)&&(!game||s.game===game)&&s.t>=+start&&s.t<=now);
 const daily=Array.from({length:days},(_,i)=>{const d=new Date(start);d.setDate(d.getDate()+i);const end=new Date(d);end.setDate(end.getDate()+1);return {date:d.toLocaleDateString(undefined,{month:'short',day:'numeric'}),rounds:0,points:0,seconds:0,untimed:0,from:+d,to:+end};});
 const records=new Map<string,{game:string;variant:string;stage:number;best:number;first:number;latest:number;rounds:number;stars:number;firstAt:number;latestAt:number}>();
 for(const s of rounds){
  const day=daily.find(d=>s.t>=d.from&&s.t<d.to);
  if(day){day.rounds++;day.points+=s.points;day.seconds+=s.seconds??0;if(s.seconds===undefined)day.untimed++;}
  const variant=s.variant??'',stage=s.stage??1,key=JSON.stringify([s.game,variant,stage]);
  const r=records.get(key);
  if(!r){records.set(key,{game:s.game,variant,stage,best:s.score,first:s.score,latest:s.score,rounds:1,stars:s.stars??0,firstAt:s.t,latestAt:s.t});continue;}
  r.best=Math.max(r.best,s.score);r.stars=Math.max(r.stars,s.stars??0);r.rounds++;
  if(s.t<r.firstAt){r.firstAt=s.t;r.first=s.score;}if(s.t>=r.latestAt){r.latestAt=s.t;r.latest=s.score;}
 }
 return {daily,rounds:rounds.length,points:rounds.reduce((n,s)=>n+s.points,0),seconds:rounds.reduce((n,s)=>n+(s.seconds??0),0),untimed:rounds.filter(s=>s.seconds===undefined).length,records:[...records.values()].sort((a,b)=>(GAME_NAMES[a.game as keyof typeof GAME_NAMES]??a.game).localeCompare(GAME_NAMES[b.game as keyof typeof GAME_NAMES]??b.game)||a.stage-b.stage||a.variant.localeCompare(b.variant))};
}
