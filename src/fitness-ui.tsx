import { useEffect, useRef, useState } from 'react';
import { PRACTICE, type Practice } from './gameplay.ts';
import { STEP_LABEL, newStep, defaultSteps, normalizePrefs, prefsFor, fitnessReport, isGame, stepSeconds, timerRemaining, type FitnessData, type FitnessPrefs, type StepKind, type WorkoutStep, type RankedRow } from './fitness.ts';
const fmt=(s:number)=>Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
export function FitnessDashboard({who, data, sessions, onSave, onStart, warning, simulation}: {who:string;data?:FitnessData;sessions:RankedRow[];onSave:(p:FitnessPrefs)=>void;onStart:(steps:WorkoutStep[])=>void;warning:string;simulation:boolean}) {
 const [draft,setDraft]=useState(()=>prefsFor(data,who)),[days,setDays]=useState(7),[notice,setNotice]=useState('');
 const report=fitnessReport(sessions,data,who,days),today=fitnessReport(sessions,data,who,1),week=fitnessReport(sessions,data,who,7);
 const saved=prefsFor(data,who),max=Math.max(1,...report.daily.map(d=>d.play));
 const edit=(i:number,v:Partial<WorkoutStep>)=>setDraft(p=>({...p,steps:p.steps.map((s,k)=>i===k?{...s,...v}:s)}));
 const move=(i:number,dir:number)=>setDraft(p=>{const steps=[...p.steps];[steps[i],steps[i+dir]]=[steps[i+dir],steps[i]];return {...p,steps};});
 return <div className="fitness-layout">
  <section className="panel fitness-panel"><h2>{who} · Activity</h2>{simulation&&<p className="dim">Simulation data stays separate from real-camera activity.</p>}
   <div className="fitness-kpis"><div><small>Today · game time</small><strong>{fmt(today.play)}</strong><progress value={Math.min(today.play,saved.goalMinutes*60)} max={saved.goalMinutes*60}/><small>Goal {saved.goalMinutes} min</small></div>
    <div><small>Active days · last 7</small><strong>{week.activeDays}/{saved.goalDays}</strong><progress max={saved.goalDays} value={Math.min(week.activeDays,saved.goalDays)}/></div></div>
   <div className="row"><h2 className="grow">Activity report</h2><div className="seg">{[7,30].map(n=><button key={n} aria-pressed={days===n} onClick={()=>setDays(n)}>{n} days</button>)}</div></div>
   <div className="fitness-chart" role="img" aria-label={report.daily.map(d=>d.date+': '+d.play+' seconds').join(', ')}>
    {report.daily.map((d,i)=><div key={i} title={d.date+' · '+fmt(d.play)}><span style={{height:Math.max(2,d.play/max*100)+'%',opacity:d.play?1:.25}}/>{(days===7||i%5===0||i===days-1)&&<small>{d.date}</small>}</div>)}
   </div>
   <dl className="tracking-metrics"><dt>Measured gameplay</dt><dd>{fmt(report.play)}</dd><dt>Ranked / practice rounds</dt><dd>{report.ranked} / {report.practice}</dd><dt>Guided timer time</dt><dd>{fmt(report.guided)}</dd><dt>Recovery timer time</dt><dd>{fmt(report.rest)}</dd><dt>Completed routines</dt><dd>{report.routines}</dd><dt>Activity points</dt><dd>{report.points}</dd><dt>Older untimed rounds</dt><dd>{report.untimed}</dd></dl>
   <p className="dim">Gameplay time is measured by the game clock; timer time is self-reported. Neither measures exercise intensity or calories.</p>
  </section>
  <section className="panel fitness-panel"><h2>Personal goals and reminders</h2>
   <label>Daily gameplay minutes<input type="number" min={1} max={180} value={draft.goalMinutes} onChange={e=>setDraft(p=>({...p,goalMinutes:Number(e.target.value)}))}/></label>
   <label>Active days per week<input type="number" min={1} max={7} value={draft.goalDays} onChange={e=>setDraft(p=>({...p,goalDays:Number(e.target.value)}))}/></label>
   <label>In-app break reminder (minutes, 0 = off)<input type="number" min={0} max={60} value={draft.remindMinutes} onChange={e=>setDraft(p=>({...p,remindMinutes:Number(e.target.value)}))}/></label>
   <h2>Build your routine</h2><p className="dim">Gentle Slice Zen needs no intentional jumping. Run still includes jump and duck obstacles. Choose comfortable movements and stop if uncomfortable.</p>
   <div className="fitness-steps">{draft.steps.map((s,i)=><div className="fitness-step" key={i}><b>{i+1}</b><select aria-label={'Step '+(i+1)+' type'} value={s.kind} onChange={e=>edit(i,newStep(e.target.value as StepKind))}>{Object.entries(STEP_LABEL).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select>
   {isGame(s)?<select aria-label={'Step '+(i+1)+' difficulty'} value={s.practice} onChange={e=>edit(i,{practice:e.target.value as Practice})}>{Object.entries(PRACTICE).map(([v,p])=><option key={v} value={v}>{p.label} · {p.seconds}s</option>)}</select>:<select aria-label={'Step '+(i+1)+' duration'} value={s.seconds} onChange={e=>edit(i,{seconds:Number(e.target.value)})}>{Array.from(new Set([10,15,30,45,60,90,120,180,300,600,s.seconds])).sort((a,b)=>a-b).map(n=><option key={n} value={n}>{n}s</option>)}</select>}
   <button aria-label={'Move step '+(i+1)+' up'} disabled={!i} onClick={()=>move(i,-1)}>↑</button><button aria-label={'Move step '+(i+1)+' down'} disabled={i===draft.steps.length-1} onClick={()=>move(i,1)}>↓</button><button aria-label={'Remove step '+(i+1)} disabled={draft.steps.length===1} onClick={()=>setDraft(p=>({...p,steps:p.steps.filter((_,k)=>k!==i)}))}>×</button></div>)}</div>
   <div className="row"><button disabled={draft.steps.length>=12} onClick={()=>setDraft(p=>({...p,steps:[...p.steps,newStep('rest')]}))}>+ Step</button><button onClick={()=>setDraft(p=>({...p,steps:defaultSteps()}))}>Gentle routine</button></div>
   <p className="dim">{draft.steps.length} steps · {fmt(draft.steps.reduce((n,s)=>n+stepSeconds(s),0))} planned (excludes game countdowns)</p>
   <div className="row"><button onClick={()=>{const p=normalizePrefs(draft,who);setDraft(p);onSave(p);setNotice('Goals and routine updated.');}}>Save settings</button><button className="primary" onClick={()=>{const p=normalizePrefs(draft,who);onSave(p);onStart(p.steps);}}>Start routine</button></div><p role="status">{notice||warning}</p>
  </section>
 </div>;
}
const advice:Partial<Record<StepKind,string>>={warmup:'Choose comfortable, easy movements to prepare for play. Move within your own range.',rest:'Take a break. Relax and drink water if needed.',cooldown:'Slow down and move gently if comfortable.',run:'Lean, duck or jump as the game requires. Choose another step if these movements are unsuitable.',slice:'Sweep your hands comfortably. Stay within your clear play area.'};
export function RoutineStep({step, index, total, ready, onDone, onSkip, onPlay}:{step:WorkoutStep;index:number;total:number;ready:boolean;onDone:()=>void;onSkip:()=>void;onPlay:()=>void}){
 const [left,setLeft]=useState(step.seconds*1000),[running,setRunning]=useState(false);
 const cb=useRef(onDone),fired=useRef(false);cb.current=onDone;
 useEffect(()=>{if(!running)return;let last=performance.now();const id=setInterval(()=>{const now=performance.now(),delta=now-last;last=now;setLeft(v=>timerRemaining(v,delta,true,document.hidden));},100);
 const hide=()=>{if(document.hidden)setRunning(false);};document.addEventListener('visibilitychange',hide);
 return()=>{clearInterval(id);document.removeEventListener('visibilitychange',hide);};},[running]);
 useEffect(()=>{if(left<=0&&!fired.current&&!isGame(step)){fired.current=true;setRunning(false);cb.current();}},[left,step]);
 return <section className="panel routine-step"><p className="dim">Step {index+1} of {total}</p><h1>{STEP_LABEL[step.kind]}</h1><p>{advice[step.kind]??'Follow the movement cues at a comfortable pace.'}</p>
 {isGame(step)?<><h2>{PRACTICE[step.practice].label} · {stepSeconds(step)}s practice</h2><button className="primary" disabled={!ready} onClick={onPlay}>Play {STEP_LABEL[step.kind]}</button>{!ready&&<p className="dim">Step into camera view to play.</p>}</>:<><strong className="routine-clock num" role="timer">{fmt(Math.ceil(left/1000))}</strong><progress max={step.seconds*1000} value={step.seconds*1000-left}/><div className="row"><button className="primary" onClick={()=>setRunning(v=>!v)}>{running?'Pause timer':left===step.seconds*1000?'Start timer':'Resume timer'}</button><button onClick={()=>{setRunning(false);setLeft(step.seconds*1000);}}>Reset</button></div></>}
 <button onClick={onSkip}>Skip step (not logged)</button></section>;
}
