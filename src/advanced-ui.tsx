import { useState } from 'react';
import { GAME_NAMES, MOTION_GAMES, type MotionId } from './game-catalog.ts';
import { competition, leaderboard, recommend, skillSummary, type PracticeOptions } from './advanced.ts';
import { PRACTICE, type Practice } from './gameplay.ts';
import type { Db } from './stats.ts';

export function TrainingHub({db,who,onTrain,onCompete}:{db:Db;who:string;onTrain:(game:MotionId,practice:Practice,options:PracticeOptions)=>void;onCompete:(game:MotionId)=>void}){
 const [focus,setFocus]=useState<'variety'|'reach'|'balance'|'memory'|'timing'>('variety');
 const rows=[...db.sessions,...(db.fitness?.logs??[])],pick=recommend(rows,who,focus);
 return <div className="data-layout advanced-layout">
  <section className="panel data-panel">
   <h2>Personalized training · {who}</h2>
   <label>Movement focus<select value={focus} onChange={e=>setFocus(e.target.value as typeof focus)}><option value="variety">Variety</option><option value="reach">Hand reach & coordination</option><option value="balance">Side movement & control</option><option value="memory">Memory</option><option value="timing">Timing & reaction</option></select></label>
   <h2>{GAME_NAMES[pick.game]}</h2><p>{pick.reason}</p><p className="dim">{PRACTICE[pick.practice].label} · {pick.seconds}s · stage 1. Adaptive pace and target size adjust to your cue results. Unranked.</p>
   <button className="primary" onClick={()=>onTrain(pick.game,pick.practice,{seconds:pick.seconds,adaptive:true,guided:true})}>Start recommended drill</button>
   <h2>Guided tutorials</h2><p className="dim">20-second gentle drills at stage 1, with on-screen movement hints. Choose a comfortable range.</p>
   <div className="tutorial-grid">{MOTION_GAMES.map(g=><button key={g.id} onClick={()=>onTrain(g.id,'gentle',{seconds:20,guided:true})}>{g.icon} {g.name}</button>)}</div>
  </section>
  <section className="panel data-panel">
   <h2>Daily & weekly local cups</h2><p className="dim">Each cup uses one rotating motion game, standard ranked stage 1, full 60-second rounds. Best score per local profile; ties share a rank. No online leaderboard.</p>
   {(['daily','weekly'] as const).map(kind=>{const event=competition(kind),leaders=leaderboard(db.sessions,db.profiles,event);return <section key={kind} className="cup">
    <div className="row"><h2 className="grow">{kind==='daily'?'Daily cup':'Weekly cup'} · {GAME_NAMES[event.game]}</h2><button onClick={()=>onCompete(event.game)}>Enter {kind} cup</button></div>
    <p className="dim">Ends {new Date(event.end).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})}</p>
    {leaders.length?<table><thead><tr><th>Rank</th><th>Player</th><th>Score</th></tr></thead><tbody>{leaders.map(r=><tr key={r.who}><td>{r.rank}</td><td>{r.who}</td><td>{r.score}</td></tr>)}</tbody></table>:<p className="dim">No eligible rounds yet. Play to set the first score.</p>}
   </section>;})}
  </section>
  <section className="panel data-panel data-wide">
   <h2>Recent cue analytics · {who}</h2><p className="dim">Last five measured rounds per game, ranked or practice. Hit rate reflects game cues, not medical or fitness measurements.</p>
   <div className="data-table"><table><thead><tr><th>Game</th><th>Measured rounds</th><th>Hits</th><th>Misses</th><th>Accuracy</th><th>Best streak</th></tr></thead><tbody>{MOTION_GAMES.map(g=>{const r=skillSummary(rows,who,g.id);return <tr key={g.id}><td>{g.name}</td><td>{r.rounds}</td><td>{r.rounds?r.hits:'—'}</td><td>{r.rounds?r.misses:'—'}</td><td>{r.accuracy===null?'—':r.accuracy+'%'}</td><td>{r.rounds?r.bestStreak:'—'}</td></tr>;})}</tbody></table></div>
  </section>
 </div>;
}
