import {useEffect,useState} from 'react';
import {deviceChecks} from './device.ts';
import {feed,perf,players,sim,track} from './pose.ts';
export function DeviceSetup({starting,error,connect,disconnect,finish,settings,back}:{starting:boolean;error:string;connect:()=>void;disconnect:()=>void;finish:()=>void;settings:()=>void;back:()=>void}){
  const [caps,refresh]=useState(deviceChecks);
  const [,tick]=useState(0);
  const [renderFps,setRenderFps]=useState<number|null>(null);
  useEffect(()=>{let raf=0,count=0,started=performance.now();const sample=(now:number)=>{if(document.hidden){count=0;started=now;}else{count++;if(now-started>=1000){setRenderFps(Math.round(count*1000/(now-started)));count=0;started=now;}}raf=requestAnimationFrame(sample);};raf=requestAnimationFrame(sample);return()=>cancelAnimationFrame(raf);},[]);
  useEffect(()=>{const id=setInterval(()=>tick(v=>v+1),500);return()=>clearInterval(id);},[]);
  const connected=sim?perf.delegate==='sim':!!feed.video&&!starting;
  const rows:[string,string][]=[
    ['Secure connection',caps.secure?'Ready':'HTTPS required'],
    ['Camera API',caps.camera?'Available':'Unavailable'],
    ['Frame delivery',caps.frameCallbacks?'Native video callbacks':'Compatible animation-frame fallback'],
    ['Tracking acceleration',caps.worker?'Worker available':'Inline fallback'],
    ['3D graphics',caps.webgl?'WebGL 2 available':'3D games may be unavailable'],
    ['Local storage',caps.storage?'Available':'Scores may not persist'],
    ['Fullscreen',caps.fullscreen?'Available':'Use browser or device controls'],
  ];
  return <div className="screen tracking-screen device-screen">
    <div className="row"><h1 className="grow">Device setup</h1><button disabled={starting} onClick={back}>← Back</button></div>
    <section className="panel"><h2>1. Check this device</h2><dl className="tracking-metrics">{rows.map(([label,value])=><div className="device-check" key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl><button onClick={()=>refresh(deviceChecks())}>Recheck device</button><p className="dim">Availability checks do not guarantee camera permission or real-world tracking performance.</p></section>
    <section className="panel"><h2>2. Connect and check framing</h2>
      <p>Place your phone or tablet securely near the TV, use landscape if comfortable, and cast or mirror from that device. Keep enough clear floor space and your whole body in view.</p>
      <p>Romp uses the camera locally; the setup check does not upload video or ask for microphone access.</p>
      <p role="status">{starting?'Connecting camera and loading tracking model…':connected?sim?'Simulation connected':`Camera connected · ${track.camera||'Detecting format'} · ${perf.fps.toFixed(0)} tracking FPS`:'Not connected'}</p>
      <p className="dim">Display frame rate: {renderFps===null?'Measuring…':renderFps+' FPS'} (setup screen only, not gameplay).</p>
      {connected&&!sim&&<p>{players[0].present?`Player detected · ${players[0].hands.filter(h=>h.seen).length}/2 hands visible`:'Step into the camera view.'}</p>}
      {error&&<p role="alert" className="error">{error}</p>}
      <div className="row"><button className="primary" disabled={starting||connected||(!sim&&(!caps.secure||!caps.camera))} onClick={connect}>{sim?'Start simulation':'Connect camera'}</button>{!sim&&connected&&<button data-touch-only onClick={disconnect}>Disconnect camera</button>}<button disabled={starting} onClick={settings}>Camera settings &amp; calibration</button></div>
      {!connected&&!sim&&<p className="dim">If permission is denied, allow access in your browser’s site settings and retry. Close other camera apps if the camera is busy.</p>}
    </section>
    <section className="panel"><h2>3. Start playing</h2><p>Use touch or mouse, or point with a hand and close your fist. Hold-to-select is also available in camera settings.</p><button className="primary" disabled={!connected||starting} onClick={finish}>Open game library</button></section>
  </div>;
}
