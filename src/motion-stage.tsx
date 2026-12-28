import { useContext, useEffect, useRef, useState, type CSSProperties } from 'react';
import { Shell, type Playable } from './stage.tsx';
import { accuracy, adaptLabel, adaptiveFactors, freshAdapt, observeCue } from './advanced.ts';
import type { GameProps } from './kit.ts';
import { players, sim, isLow } from './pose.ts';
import { type MotionId, MOTION_GAMES } from './game-catalog.ts';
import { GRID, hitRadius, cueAt, duration, period, stepPlayer, closeCue, freshPlayer, notes, type Cue, type Input, type Dot, type PlayerState } from './motion-core.ts';
const MOVE_LABEL={left:'LEAN LEFT',right:'LEAN RIGHT',center:'RETURN TO CENTER',raise:'RAISE BOTH HANDS',duck:'COMFORTABLE DUCK'};
const PALETTE=['#65e8ef','#ffbf69'];
const dot=(p:Dot):CSSProperties=>({left:(50+p.x*44)+'%',top:(50-p.y*44)+'%'});
function playerInput(p:number,mouse:(Dot|null)[]):Input {
 const pl=players[p];
 const hands=pl.hands.map(h=>({x:h.x,y:h.y,seen:h.seen&&(sim||performance.now()-h.t<600),speed:Math.hypot(h.vx,h.vy)})) as Input['hands'];
 if(sim&&mouse[p])hands[1]={...hands[1],...mouse[p]!,seen:true};
 // In simulation the left hand's A key is visible even before a camera-like mouse event.
 if(sim&&!hands[0].seen)hands[0]={x:-.5,y:-.5,seen:true,speed:0};
 return {present:sim||pl.present,hands,steer:pl.steer,low:isLow(pl)};
}
function textFor(id:MotionId,c:Cue,fraction:number,s:PlayerState){
 if(c.preview)return 'MEMORIZE THE NUMBERED ORDER';
 if(s.resolved)return s.streak?'NICE!':'NEXT CUE';
 switch(id){
 case 'beacon':return 'REACH & HOLD';
 case 'pulsepads':return 'QUICK REACH';
 case 'levelline':return 'KEEP MARKER IN THE ZONE';
 case 'echo':return 'RECALL THE NEXT TILE';
 case 'orbitbeat':return fraction>=.53&&fraction<=.8?'NOW — REACH':'WAIT FOR THE PULSE';
 case 'signal':return fraction<c.wait!?'WAIT — STAY CLEAR':'GO — REACH';
 case 'twintrace':return 'MATCH BOTH HANDS';
 case 'motionmix':return MOVE_LABEL[c.action!];
 }
}
function Arena({id,c,fraction,p,input,state,radius,onPointer,name,guided}:{id:MotionId;c:Cue;fraction:number;p:number;input:Input;state:PlayerState;radius:number;onPointer:(d:Dot)=>void;name:string;guided:boolean}){
 const showHands=id!=='levelline'&&id!=='motionmix'||c.action==='raise';
 const targetColor=id==='signal'&&fraction<c.wait!?'#fb7185':id==='orbitbeat'&&!(fraction>=.53&&fraction<=.8)?'#a78bfa':'#a7f3d0';
 const target=(d:Dot,k:string,color=targetColor)=> <span key={k} className="motion-target" style={{...dot(d),'--cue':color,width:((radius+(id==='pulsepads'?.04:id==='twintrace'?.05:0))*88)+'%',height:((radius+(id==='pulsepads'?.04:id==='twintrace'?.05:0))*88)+'%'} as CSSProperties}><span/></span>;
 return <section className="motion-player" style={{'--player':PALETTE[p]} as CSSProperties}>
  <div className="motion-player-head"><b>{name}</b><strong className="num">{state.score}</strong><span>{state.streak} streak · {accuracy({hits:state.hits,misses:state.misses,bestStreak:state.best})===null?'—':accuracy({hits:state.hits,misses:state.misses,bestStreak:state.best})+'%'}</span></div>
  <div className="motion-arena" onPointerMove={e=>{if(!sim)return;const r=e.currentTarget.getBoundingClientRect();onPointer({x:Math.max(-1,Math.min(1,(e.clientX-r.left-r.width/2)/(r.width*.44))),y:Math.max(-1,Math.min(1,(r.top+r.height/2-e.clientY)/(r.height*.44)))});}}>
   <p className="motion-instruction" role="status">{!input.present?'STEP INTO VIEW':textFor(id,c,fraction,state)}</p>
   {id==='levelline'?<><div className="motion-track"/><span className="motion-level-zone" style={{left:(50+c.target.x*44)+'%',width:(radius*88)+'%'}}/><span className="motion-level-marker" style={{left:(50+input.steer*44)+'%'}}>◆</span></>:
    id==='motionmix'?<div className="motion-body-cue"><strong>{c.action==='left'?'←':c.action==='right'?'→':c.action==='center'?'◇':c.action==='raise'?'↑↑':'↓'}</strong><span>{MOVE_LABEL[c.action!]}</span></div>:
    id==='echo'?GRID.map((d,i)=><span key={i} className={'motion-tile'+(c.preview&&c.sequence?.includes(i)?' lit':'')} style={{...dot(d),width:(radius*88)+'%',height:(radius*88)+'%'}}>{c.preview?c.sequence?.map((v,k)=>v===i?k+1:null).filter(v=>v!==null).join(' · '):i+1}</span>):
    <>{target(c.target,'first')}{c.other&&target(c.other,'second','#fbbf24')}{id==='orbitbeat'&&<span className="motion-orbit" style={{...dot(c.target),width:(radius*88)+'%',height:(radius*88)+'%',transform:`translate(-50%,-50%) scale(${Math.max(.6,2.8-fraction*3)})`}}/>}</>}
   {showHands&&input.hands.map((h,i)=>h.seen&&<span className={'motion-hand hand-'+i} key={i} style={dot(h)}>{i===0?'L':'R'}</span>)}
   {state.resolved&&<span className={'motion-feedback '+(state.streak?'win':'miss')}>{state.streak?'+10':'MISS'}</span>}
  </div>
  {guided&&<p className="motion-guide">{c.preview?'Watch first. Recall begins on the next cue.':state.resolved?'Reset to a comfortable position for the next cue.':id==='signal'?'Stay clear until GO.':id==='orbitbeat'?'Enter the target at the pulse, not before.':id==='levelline'?'Keep feet planted and lean gently.':id==='twintrace'?'Match left and right together.':id==='motionmix'?'Follow the arrow within a comfortable range.':'Move toward the cue, then reset.'}</p>}
  <div className="motion-timebar"><span style={{width:Math.max(0,100*(1-fraction))+'%'}}/></div>
 </section>;
}
function MotionStage({id,n,stage,practice,practiceOptions:options,names,onEnd,onReady}:GameProps&{id:MotionId}){
 const shell=useContext(Shell), paused=useRef(shell.paused),end=useRef(onEnd);end.current=onEnd;paused.current=shell.paused;
 const mouse=useRef<(Dot|null)[]>([null,null]),state=useRef(Array.from({length:n},freshPlayer));
 const full=practice&&options?.seconds?options.seconds:duration(practice),baseGap=period(id,stage,practice),adaptive=!!practice&&n===1&&options?.adaptive===true,guided=!!practice&&options?.guided===true;
 const [view,setView]=useState(()=>({time:-3,cue:cueAt(id,0,stage,practice),fraction:0,inputs:Array.from({length:n},(_,p)=>playerInput(p,mouse.current)),states:state.current.map(s=>({...s})),level:0}));
 useEffect(()=>{
  let frame=0,last=performance.now(),elapsed=-3,paint=0,previous:Cue|undefined,done=false;
  let cueStart=0,index=0,c=cueAt(id,0,stage,practice),gap=baseGap,adapt=freshAdapt();
  onReady?.();
  const loop=(now:number)=>{
   const dt=Math.min(.05,Math.max(0,(now-last)/1000));last=now;
   if(!paused.current&&!document.hidden&&!done){
    elapsed+=dt;
    if(elapsed>=full){state.current.forEach(s=>closeCue(s,previous));done=true;end.current(state.current.map(s=>s.score),state.current.map(notes),full);return;}
    if(elapsed>=cueStart+gap){
      if(previous){state.current.forEach(s=>closeCue(s,previous));if(adaptive&&!previous.preview)adapt=observeCue(adapt,state.current[0].streak>0);}
      cueStart+=gap;index++;c=cueAt(id,index,stage,practice);
      gap=adaptive?baseGap/adaptiveFactors(adapt.level).pace:baseGap;
    }
    const fraction=Math.max(0,(elapsed-cueStart)/gap);
    const inputs=Array.from({length:n},(_,p)=>playerInput(p,mouse.current));
    if(elapsed>=0){
     previous=c;state.current.forEach((s,p)=>stepPlayer(id,s,c,inputs[p],fraction,dt,stage,practice,adaptive?adaptiveFactors(adapt.level).radius:1));
    }
    if(now-paint>=30){paint=now;setView({time:elapsed,cue:c,fraction,inputs,states:state.current.map(s=>({...s})),level:adapt.level});}
   }
   frame=requestAnimationFrame(loop);
  };
  frame=requestAnimationFrame(loop);
  return()=>cancelAnimationFrame(frame);
 },[]);
 const game=MOTION_GAMES.find(g=>g.id===id)!;
 return <div className="motion-stage" style={{'--game':game.tone[0]} as CSSProperties}><header className="motion-header"><div><strong>{game.name}</strong><small>Stage {stage}{practice?' · Practice':''}{adaptive?' · Adaptive: '+adaptLabel(view.level):''}{guided?' · Guided':''}</small></div><span className="motion-clock num">{view.time<0?Math.ceil(-view.time):Math.ceil(full-view.time)}s</span><button onClick={shell.pause}>Pause</button></header>
 <div className="motion-boards" style={{gridTemplateColumns:`repeat(${n}, minmax(0,1fr))`}}>{view.states.map((s,p)=><Arena key={p} id={id} c={view.cue} fraction={view.fraction} p={p} input={view.inputs[p]} state={s} radius={hitRadius(stage,practice)*(adaptive?adaptiveFactors(view.level).radius:1)} name={names?.[p]??'Player '+(p+1)} guided={guided} onPointer={d=>{mouse.current[p]=d;}}/>)}</div>
 {view.time<0&&<div className="motion-countdown" aria-live="polite">{Math.ceil(-view.time)}</div>}
 <footer>{sim?'Simulation: mouse moves right hand, A raises left hand, arrows control lean / duck.':'Stay within your clear play area. Use comfortable movement.'}</footer></div>;
}
export function motionGame(id:MotionId):Playable{
 return Object.assign((props:GameProps)=><MotionStage {...props} id={id}/>,{warm:()=>{}});
}
