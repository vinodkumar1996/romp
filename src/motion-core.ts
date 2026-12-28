import type { MotionId } from './game-catalog.ts';
import { practiceRules, type Practice } from './gameplay.ts';
export type Dot={x:number;y:number};
export type MotionHand=Dot&{seen:boolean;speed:number};
export type Input={present:boolean;hands:[MotionHand,MotionHand];steer:number;low:boolean};
export type Cue={index:number;target:Dot;other?:Dot;direction?:number;action?:'left'|'right'|'center'|'raise'|'duck';preview?:boolean;sequence?:number[];tile?:number;wait?:number};
export type PlayerState={score:number;hits:number;misses:number;streak:number;best:number;hold:number;resolved:boolean;early:boolean;inside:boolean;index:number};
export const freshPlayer=():PlayerState=>({score:0,hits:0,misses:0,streak:0,best:0,hold:0,resolved:false,early:false,inside:false,index:-1});
export const GRID:Dot[]=[{x:-.55,y:.42},{x:.55,y:.42},{x:-.55,y:-.42},{x:.55,y:-.42}];
const hash=(i:number)=>{let x=(i+113)>>>0;x=Math.imul(x^(x>>>16),0x45d9f3b);x=Math.imul(x^(x>>>16),0x45d9f3b);return (x^(x>>>16))>>>0;};
export const duration=(practice?:Practice)=>practiceRules(practice)?.seconds??60;
export function period(id:MotionId,stage:number,practice?:Practice){
 const pace=(1+(stage-1)*.12)*(practiceRules(practice)?.pace??1);
 return Math.max(1.15,({beacon:2.4,pulsepads:2.0,levelline:2.8,echo:2.8,orbitbeat:2.2,signal:2.5,twintrace:2.8,motionmix:2.8}[id])/pace);
}
export function cueAt(id:MotionId,i:number,stage:number,practice?:Practice):Cue {
 const k=hash(i)%4,target=GRID[k];
 if(id==='beacon')return {index:i,target:GRID[(hash(Math.floor(i/4))%4+i)%4]};
 if(id==='pulsepads')return {index:i,target:{x:i%2?.58:-.58,y:i%3===0?.42:0}};
 if(id==='levelline')return {index:i,target:{x:[-.62,0,.62][(hash(Math.floor(i/3))+i)%3],y:0}};
 if(id==='echo'){
  const count=Math.min(5,2+Math.floor((stage+1)/2)),group=Math.floor(i/(count+1)),pos=i%(count+1);
  const sequence=Array.from({length:count},(_,j)=>(hash(group*7+j)%4+j)%4);
  return {index:i,target:GRID[sequence[Math.max(0,pos-1)]],preview:pos===0,sequence,tile:sequence[Math.max(0,pos-1)]};
 }
 if(id==='orbitbeat'||id==='signal')return {index:i,target,wait:id==='signal'?.38+(hash(i+3)%20)/100:undefined};
 if(id==='twintrace')return {index:i,target:{x:-.5,y:k%2?.5:-.5},other:{x:.5,y:k<2?.5:-.5}};
 const options:Cue['action'][]=practice==='gentle'?['left','center','right','raise']:['left','center','right','raise','duck'];
 return {index:i,target:{x:0,y:0},action:options[(hash(Math.floor(i/options.length))+i)%options.length]};
}
export const hitRadius=(stage:number,practice?:Practice)=>Math.max(.16,.29-(stage-1)*.023+(practice==='gentle'?.05:0));
const near=(h:MotionHand,d:Dot,r:number)=>h.seen&&Math.hypot(h.x-d.x,h.y-d.y)<=r;
function hit(s:PlayerState){s.resolved=true;s.hits++;s.streak++;s.best=Math.max(s.best,s.streak);s.score+=10;}
function miss(s:PlayerState){s.resolved=true;s.misses++;s.streak=0;}
export function closeCue(s:PlayerState,previous?:Cue){if(previous&&!previous.preview&&!s.resolved)miss(s);}
export function stepPlayer(id:MotionId,s:PlayerState,c:Cue,input:Input,fraction:number,dt:number,stage:number,practice?:Practice,radiusFactor=1){
 if(s.index!==c.index){s.index=c.index;s.resolved=false;s.hold=0;s.early=false;s.inside=false;}
 if(c.preview||s.resolved||!input.present)return;
 const radius=hitRadius(stage,practice)*radiusFactor;
 const inside=input.hands.some(h=>near(h,c.target,radius)),entry=inside&&!s.inside;s.inside=inside;
 let condition=false,hold=.16;
 switch(id){
  case 'beacon':condition=inside;break;
  case 'pulsepads':condition=input.hands.some(h=>near(h,c.target,radius+.04)&&h.speed>(practice==='gentle'?.6:1));hold=0;break;
  case 'levelline':condition=Math.abs(input.steer-c.target.x)<radius;hold=.65;break;
  case 'echo':{
   condition=inside;break;
  }
  case 'orbitbeat':if(entry&&fraction>=.53&&fraction<=.8){hit(s);return;}break;
  case 'signal':if(fraction<c.wait!&&inside){miss(s);return;}condition=fraction>=c.wait!&&inside;hold=.08;break;
  case 'twintrace':condition=near(input.hands[0],c.target,radius+.05)&&near(input.hands[1],c.other!,radius+.05);hold=.25;break;
  case 'motionmix':condition=c.action==='left'?input.steer<-.38:c.action==='right'?input.steer>.38:c.action==='center'?Math.abs(input.steer)<.18&&!input.low:c.action==='duck'?input.low:input.hands.every(h=>h.seen&&h.y>.42);hold=.25;break;
 }
 s.hold=condition?s.hold+dt:0;
 if(condition&&s.hold>=hold)hit(s);
}
export function notes(s:PlayerState){return [s.hits+' cues completed',s.misses+' missed','Best streak '+s.best];}
