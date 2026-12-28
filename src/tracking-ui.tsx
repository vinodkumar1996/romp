import { useEffect, useRef, useState } from 'react';
import { settings, saveSettings, defaults, type TrackingSettings, type CalibrationSample } from './tracking-settings.ts';
import { applyTuning, calibrate, calibrationSample, resetCalibration, track, perf, playerCount, sim, feed } from './pose.ts';
export function TrackingControls({restart}: {restart:()=>void}) {
  const [draft, setDraft] = useState({...settings});
  const [notice, setNotice] = useState('');
  const [slot,setSlot] = useState(0);
  const [phase,setPhase] = useState('');
  const [,tick] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  useEffect(()=>{const id=setInterval(()=>tick(v=>v+1),500);return()=>{clearInterval(id);clearInterval(timer.current);};},[]);
  const field = <K extends keyof TrackingSettings>(key:K,value:TrackingSettings[K])=>setDraft(d=>({...d,[key]:value}));
  const select = <K extends keyof TrackingSettings>(key:K,label:string, choices: [TrackingSettings[K],string][]) =>
    <label>{label}<select disabled={!!phase} value={String(draft[key])} onChange={e=>{const found=choices.find(([v])=>String(v)===e.target.value);if(found)field(key,found[0]);}}>{choices.map(([v,l])=><option key={String(v)} value={String(v)}>{l}</option>)}</select></label>;
  const startCalibration = (kind:'neutral'|'reach')=>{
    clearInterval(timer.current); setNotice(''); const started=performance.now(), samples:CalibrationSample[]=[];
    setPhase('Get ready… 2 seconds');
    timer.current=setInterval(()=>{
      const elapsed=performance.now()-started, duration=kind==='neutral'?2500:4500;
      if(elapsed<2000)return;
      setPhase((kind==='neutral'?'Stand still: ':'Sweep both hands comfortably left, right and up: ')+Math.max(0,Math.ceil((duration+2000-elapsed)/1000))+'s');
      const sample=calibrationSample(slot);
      if(sample && samples.at(-1)?.t!==sample.t)samples.push(sample);
      if(elapsed>=duration+2000){
        clearInterval(timer.current);setPhase('');
        setNotice(calibrate(slot,kind,samples)?'Calibration applied for this camera session.':'Not enough stable, visible movement. Keep your whole body in view and try again.');
      }
    },100);
  };
  const save=()=>{
    const reconnect = draft.model!==settings.model||draft.facing!==settings.facing||draft.resolution!==settings.resolution||draft.fps!==settings.fps||draft.adaptive!==settings.adaptive||draft.press!==settings.press;
    const persisted=saveSettings(draft); applyTuning();
    setNotice(persisted?'Settings saved.':'Settings applied for this session; browser storage unavailable.');
    if(reconnect && feed.video)restart();
  };
  return <div className="tracking-layout">
    <section className="panel tracking-settings">
      <h2>Camera and controls</h2>
      {select('facing','Camera direction',[['user','Front / self-facing'],['environment','Rear / outward-facing']])}
      {select('resolution','Requested resolution',[[360,'360p'],[480,'480p'],[720,'720p'],[1080,'1080p']])}
      {select('fps','Requested frame rate',[[24,'24 FPS'],[30,'30 FPS'],[60,'60 FPS']])}
      {select('model','Pose model',[['full','Precise'],['lite','Fast']])}
      {select('sensitivity','Motion sensitivity',[['low','Low'],['normal','Normal'],['high','High']])}
      {select('smoothing','Hand smoothing',[['steady','Steady'],['balanced','Balanced'],['quick','Responsive']])}
      {select('press','Menu activation',[['fist','Fist'],['hold','Hold still']])}
      {select('dwell','Hold duration',[[800,'0.8 s'],[1500,'1.5 s'],[2200,'2.2 s']])}
      <label>Adaptive camera quality<input type="checkbox" disabled={!!phase} checked={draft.adaptive} onChange={e=>field('adaptive',e.target.checked)}/></label>
      <div className="row"><button className="primary" disabled={!!phase} onClick={save}>Save settings</button><button disabled={!!phase} onClick={()=>setDraft({...defaults})}>Restore defaults</button></div>
      <p className="dim">Camera and model changes require restarting tracking. Camera requests depend on device support.</p>
    </section>
    <section className="panel tracking-settings">
      <h2>Calibration</h2>
      <p className="dim">Keep your entire body visible, with clear space around you. No jumping is required. Calibration is session-only.</p>
      <label>Player<select disabled={!!phase} value={slot} onChange={e=>setSlot(Number(e.target.value))}>{Array.from({length:playerCount()},(_,i)=><option key={i} value={i}>Player {i+1}</option>)}</select></label>
      <button disabled={!!phase||sim||!feed.video} onClick={()=>startCalibration('neutral')}>Calibrate standing position</button>
      <button disabled={!!phase||sim||!feed.video} onClick={()=>startCalibration('reach')}>Calibrate comfortable reach</button>
      <button disabled={!!phase} onClick={()=>{resetCalibration(slot);setNotice('Calibration reset.');}}>Reset calibration</button>
      {sim||!feed.video?<p className="dim">Start the real camera to calibrate.</p>:null}
      {phase&&<><p role="status">{phase}</p><button onClick={()=>{clearInterval(timer.current);setPhase('');setNotice('Calibration cancelled.');}}>Cancel</button></>}
      <p role="status">{notice}</p>
      <h2>Latency and performance</h2>
      <dl className="tracking-metrics">
        <dt>Actual camera</dt><dd>{feed.video?track.camera||'Starting…':'Not connected'}</dd>
        <dt>Tracker / camera FPS</dt><dd>{perf.fps.toFixed(0)} / {track.camFps.toFixed(0)}</dd>
        <dt>Delegate / delivery</dt><dd>{perf.delegate||'—'} / {track.frames||'—'}</dd>
        <dt>Model time</dt><dd>{track.modelMs.toFixed(1)} ms</dd>
        <dt>Pipeline P50 / P95</dt><dd>{track.samples?track.p50.toFixed(1)+' / '+track.p95.toFixed(1)+' ms':'—'}</dd>
        <dt>Recent samples</dt><dd>{track.samples}</dd>
        <dt>Adaptive quality</dt><dd>{feed.video?track.adaptive:'Not active'}</dd>
      </dl>
      <p className="dim">Latency is an estimate from the available frame timestamp to pose result (inline: inference only), not motion-to-TV latency. Camera FPS on inline fallback is an estimate.</p>
    </section>
  </div>;
}
