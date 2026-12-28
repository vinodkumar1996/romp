import { useEffect, useMemo, useRef, useState } from 'react';
import { GAME_NAMES } from './game-catalog.ts';
import { savedCopy, type Db } from './stats.ts';
import { MAX_BACKUP_BYTES, addProfile, dataCounts, fitnessCsv, makeBackup, performanceReport, rankedCsv, readBackup, removeProfile, renameProfile, resetAll, resetHistory, type RestorePreview } from './data-tools.ts';

const countText=(db:Db)=>{const c=dataCounts(db);return c.profiles+' player(s) · '+c.rounds+' ranked rounds · '+c.logs+' fitness logs';};
function download(content:string,filename:string,type:string) {
 const url=URL.createObjectURL(new Blob([content],{type}));
 const a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}
const gameName=(id:string)=>Object.hasOwn(GAME_NAMES,id)?GAME_NAMES[id as keyof typeof GAME_NAMES]:id;
const fmt=(s:number)=>Math.floor(s/60)+'m '+Math.round(s%60)+'s';
type Pending={title:string;detail:string;word:'RESTORE'|'DELETE'|'RESET';next:Db};
export function DataManager({db,simulation,onReplace,warning,initialPlayer}:{db:Db;simulation:boolean;onReplace:(db:Db)=>boolean;warning:string;initialPlayer:string}){
 const [player,setPlayer]=useState(initialPlayer),[draft,setDraft]=useState(''),[rename,setRename]=useState('');
 const [exportPlayer,setExportPlayer]=useState(''),[preview,setPreview]=useState<RestorePreview|null>(null),[pending,setPending]=useState<Pending|null>(null),[confirmText,setConfirmText]=useState(''),[notice,setNotice]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const confirmation=useRef<HTMLElement>(null),previewPanel=useRef<HTMLElement>(null),readId=useRef(0);
 useEffect(()=>{if(pending)confirmation.current?.scrollIntoView({block:'nearest'});else if(preview)previewPanel.current?.scrollIntoView({block:'nearest'});},[pending,preview]);
 const who=db.profiles.includes(player)?player:db.profiles[0];
 const exportWho=db.profiles.includes(exportPlayer)?exportPlayer:'';
 const scope=simulation?'simulation':'camera';
 const file=(name:string,ext:string)=>'romp-'+scope+'-'+name+'-'+new Date().toISOString().slice(0,10)+'.'+ext;
 const run=(fn:()=>void)=>{setNotice('');setError('');try{fn();}catch(e){setError(e instanceof Error?e.message:'Operation failed.');}};
 const commit=(next:Db,message:string)=>{
  if(!onReplace(next)){setError('Unable to save the change. Existing stored data was not replaced.');return false;}
  setNotice(message);setError('');setPreview(null);setPending(null);setConfirmText('');return true;
 };
 const prepare=(p:Pending)=>{setPreview(null);setPending(p);setConfirmText('');setError('');setNotice('');};
 const previewRaw=(raw:string,local=false)=>{setPending(null);setPreview(null);setConfirmText('');run(()=>setPreview(readBackup(raw,simulation,local)));};
 const readFile=async(f:File|undefined)=>{
  const id=++readId.current;setPreview(null);setPending(null);setConfirmText('');setNotice('');setError('');
  if(!f)return;
  if(f.size>MAX_BACKUP_BYTES){setError('Backup is larger than 5 MB.');return;}
  setBusy(true);
  try{const raw=await f.text();if(id===readId.current)previewRaw(raw);}catch{if(id===readId.current)setError('Could not read the selected file.');}finally{if(id===readId.current)setBusy(false);}
 };
 const selectCopy=(kind:'previous'|'recovery',restore:boolean)=>run(()=>{
  const raw=savedCopy(simulation,kind);if(raw===null)throw Error('No '+kind+' copy is available on this device.');
  if(restore)previewRaw(raw,true);else {download(raw,file(kind,'json'),'application/json');setNotice('Recovery copy download requested.');}
 });
 return <div className="data-layout">
  {(notice||error||warning)&&<div className="data-wide data-notice" role="status"><p className={error?'error':'dim'}>{error||notice}</p>{warning&&<p className="error">{warning}</p>}</div>}
  <section className="panel data-panel">
   <h2>Player profiles</h2>
   <label>Current player<select value={who} onChange={e=>{setPlayer(e.target.value);setRename('');}}>{db.profiles.map(p=><option key={p}>{p}</option>)}</select></label>
   <p className="dim">{db.profiles.length} profiles · {db.sessions.filter(s=>s.who===who&&!s.game.startsWith('bonus:')).length} ranked rounds for {who}</p>
   <label>New player name<input value={draft} maxLength={80} onChange={e=>setDraft(e.target.value)} placeholder="Player name"/></label>
   <button disabled={!draft.trim()||!!pending||!!preview||busy} onClick={()=>run(()=>{const next=addProfile(db,draft);if(commit(next,'Player added.')){setPlayer(next.profiles.at(-1)!);setDraft('');}})}>Add player</button>
   <label>Rename {who}<input value={rename} maxLength={80} onChange={e=>setRename(e.target.value)} placeholder={who}/></label>
   <button disabled={!rename.trim()||!!pending||!!preview||busy} onClick={()=>run(()=>{const next=renameProfile(db,who,rename);if(commit(next,'Player renamed; all history preserved.')){setPlayer(rename.trim());setRename('');}})}>Save name</button>
   <button className="danger" disabled={db.profiles.length===1||busy} onClick={()=>run(()=>prepare({title:'Delete '+who,detail:'Remove this player, ranked progress, workout settings and fitness history. Other players are unchanged.',word:'DELETE',next:removeProfile(db,who)}))}>Delete selected player</button>
  </section>
  <section className="panel data-panel">
   <h2>Backup & exports</h2><p className="dim">{countText(db)}. Data stays on this device unless you share the exported file.</p>
   <button className="primary" onClick={()=>run(()=>{download(makeBackup(db,simulation),file('backup','json'),'application/json');setNotice('JSON backup download requested.');})}>Download JSON backup</button>
   <label>CSV player filter<select value={exportWho} onChange={e=>setExportPlayer(e.target.value)}><option value="">All players</option>{db.profiles.map(p=><option key={p}>{p}</option>)}</select></label>
   <button onClick={()=>run(()=>{download(rankedCsv(db,exportWho),file('scores','csv'),'text/csv;charset=utf-8');setNotice('Scores CSV download requested.');})}>Export ranked scores CSV</button>
   <button onClick={()=>run(()=>{download(fitnessCsv(db,exportWho),file('fitness','csv'),'text/csv;charset=utf-8');setNotice('Fitness CSV download requested.');})}>Export fitness history CSV</button>
   <p className="dim">Backup includes profiles, scores, XP, fitness goals, routines and activity logs. Camera calibration, device settings and favorites are not included.</p>
  </section>
  <section className="panel data-panel">
   <h2>Restore a backup</h2><p>Restoring replaces the current {scope} data, not merges it. Review the backup first.</p>
   <label>Choose backup JSON<input type="file" accept=".json,application/json" disabled={busy} onChange={e=>{void readFile(e.target.files?.[0]);e.target.value='';}}/></label>
   {busy&&<p role="status">Validating backup…</p>}
   <h2>Local recovery copies</h2>
   <p className="dim">The previous saved snapshot is kept before every managed change. Invalid original data may have a separate recovery copy.</p>
   {(['previous','recovery'] as const).map(kind=><div className="row" key={kind}><b className="grow">{kind==='previous'?'Previous snapshot':'Corruption recovery'}</b><button disabled={busy} onClick={()=>selectCopy(kind,false)}>Download {kind}</button><button disabled={busy} onClick={()=>selectCopy(kind,true)}>Preview {kind}</button></div>)}
  </section>
  <section className="panel data-panel">
   <h2>Reset controls</h2><p className="dim">Download a backup before resetting. Each operation requires typing a confirmation.</p>
   <button className="danger" disabled={busy} onClick={()=>prepare({title:'Reset '+who+' history',detail:'Clear ranked scores, XP, badges, stars and fitness logs for this player. Keep profile and routine preferences.',word:'RESET',next:resetHistory(db,who)})}>Reset selected player history</button>
   <button className="danger" disabled={busy} onClick={()=>prepare({title:'Reset all play history',detail:'Clear ranked and fitness history for every player. Keep profiles and workout preferences.',word:'RESET',next:resetHistory(db)})}>Reset all history</button>
   <button className="danger" disabled={busy} onClick={()=>prepare({title:'Reset all saved play data',detail:'Replace all profiles, scores, routines and fitness history with the initial default profiles. Device settings and favorites stay unchanged.',word:'RESET',next:resetAll()})}>Reset all play data</button>
  </section>
  {preview&&<section className="panel data-panel data-wide" aria-label="Backup preview" ref={previewPanel}><h2>Validated backup preview</h2><p>{preview.exportedAt?new Date(preview.exportedAt).toLocaleString():'Local saved snapshot'} · {countText(preview.db)}</p><p>Players: {preview.db.profiles.join(', ')}</p><p className="dim">Restoring replaces {countText(db)} currently on this device.</p><div className="row"><button className="danger" onClick={()=>prepare({title:'Replace current data',detail:'Restore '+countText(preview.db)+'. Existing '+scope+' data will be replaced; a previous snapshot is retained.',word:'RESTORE',next:preview.db})}>Continue to restore</button><button onClick={()=>setPreview(null)}>Cancel preview</button></div></section>}
  {pending&&<section className="panel data-panel data-wide" aria-label="Confirm data change" ref={confirmation}><h2>{pending.title}</h2><p>{pending.detail}</p><p className="dim">Result: {countText(pending.next)}. A previous stored snapshot must be saved before the change proceeds.</p><label>Type {pending.word} to confirm<input autoComplete="off" value={confirmText} onChange={e=>setConfirmText(e.target.value)}/></label><div className="row"><button className="danger" disabled={confirmText!==pending.word} onClick={()=>commit(pending.next,'Data updated. Previous snapshot retained.')}>Confirm {pending.word.toLowerCase()}</button><button onClick={()=>{setPending(null);setConfirmText('');}}>Cancel change</button></div></section>}

 </div>;
}
export function PerformanceReport({db,initialPlayer}:{db:Db;initialPlayer:string}){
 const [player,setPlayer]=useState(initialPlayer),[game,setGame]=useState(''),[days,setDays]=useState(30);
 const who=db.profiles.includes(player)?player:db.profiles[0];
 const report=useMemo(()=>performanceReport(db,who,game,days),[db,who,game,days]);
 const max=Math.max(1,...report.daily.map(d=>d.points));
 return <section className="panel data-panel performance-report">
  <div className="row"><h2 className="grow">Performance trends</h2><div className="seg">{[7,30,90].map(n=><button key={n} aria-pressed={days===n} onClick={()=>setDays(n)}>{n} days</button>)}</div></div>
  <div className="row"><label>Report player<select value={who} onChange={e=>setPlayer(e.target.value)}>{db.profiles.map(p=><option key={p}>{p}</option>)}</select></label><label>Report game<select value={game} onChange={e=>setGame(e.target.value)}><option value="">All games</option>{Object.entries(GAME_NAMES).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label></div>
  <div className="data-kpis"><div><small>Ranked rounds</small><strong>{report.rounds}</strong></div><div><small>Activity points</small><strong>{report.points}</strong></div><div><small>Measured game time</small><strong>{fmt(report.seconds)}</strong></div><div><small>Untimed rounds</small><strong>{report.untimed}</strong></div></div>
  <h2>Daily ranked activity points</h2><div className="fitness-chart" role="img" aria-label={report.daily.map(d=>d.date+': '+d.points+' points').join(', ')}>{report.daily.map((d,i)=><div key={i} title={d.date+' · '+d.points+' points'}><span style={{height:Math.max(2,d.points/max*100)+'%',opacity:d.points?1:.25}}/>{(days===7||i%Math.ceil(days/6)===0||i===days-1)&&<small>{d.date}</small>}</div>)}</div>
  <h2>Personal records in selected period</h2><p className="dim">Scores are compared only within the same game, stage and mode. Change is latest minus first score, not a fitness measurement.</p>
  {report.records.length?<div className="data-table"><table className="num"><thead><tr><th>Game</th><th>Stage</th><th>Mode</th><th>Rounds</th><th>Best</th><th>Latest</th><th>Change</th><th>Stars</th></tr></thead><tbody>{report.records.map(r=><tr key={JSON.stringify([r.game,r.stage,r.variant])}><td>{gameName(r.game)}</td><td>{r.stage}</td><td>{r.variant||'Standard'}</td><td>{r.rounds}</td><td>{r.best}</td><td>{r.latest}</td><td>{r.rounds===1?'—':(r.latest-r.first>0?'+':'')+(r.latest-r.first)}</td><td>{r.stars}/3</td></tr>)}</tbody></table></div>:<p className="dim">No ranked rounds in this period.</p>}
 </section>;
}
