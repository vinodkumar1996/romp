// Device checks are local; never query camera names, transmit frames, or prompt for permissions.
export function cameraError(error: unknown): string {
  const name = (error as {name?:string}|null)?.name;
  switch(name) {
    case 'NotAllowedError': case 'PermissionDeniedError': return 'Camera permission denied. Allow camera access in this site’s browser settings, then retry. On iPhone/iPad, also check Safari camera permissions.';
    case 'NotFoundError': case 'DevicesNotFoundError': return 'No camera found. Connect or enable a camera, then retry.';
    case 'NotReadableError': case 'TrackStartError': return 'Camera is busy or unavailable. Close other camera apps, reconnect the camera, then retry.';
    case 'OverconstrainedError': case 'ConstraintNotSatisfiedError': return 'Camera settings are unsupported. Try a lower resolution or another camera direction in Tracking settings.';
    case 'SecurityError': return 'Camera access is blocked by browser or device security settings. Open Romp directly over HTTPS.';
    case 'TimeoutError': return 'Camera or tracking startup timed out. Check the permission prompt, connection and network, then retry.';
    default: return error instanceof Error && error.message ? error.message : 'Camera or tracker failed. Reconnect and retry.';
  }
}
// Timeout does not cancel a browser permission request. Dispose of any late camera/model result.
export function bounded<T>(work: Promise<T>, ms:number, dispose:(value:T)=>void=()=>{}):Promise<T>{
  return new Promise((resolve,reject)=>{
    let expired=false;
    const timer=setTimeout(()=>{expired=true;reject(new DOMException('Startup timed out','TimeoutError'));},ms);
    work.then(value=>{clearTimeout(timer);if(expired){dispose(value);return;}resolve(value);},err=>{clearTimeout(timer);if(!expired)reject(err);});
  });
}
export function freshVideoFrame(previous:number,current:number,ready:number):boolean{
  return ready>=2 && Number.isFinite(current) && current!==previous;
}
export type DeviceCapabilities={secure:boolean;camera:boolean;frameCallbacks:boolean;worker:boolean;fullscreen:boolean;storage:boolean;webgl:boolean};
export function deviceChecks():DeviceCapabilities {
  let storage=false,webgl=false;
  try { const key='romp.device-check'; const prior=localStorage.getItem(key);localStorage.setItem(key,'1');if(prior===null)localStorage.removeItem(key);else localStorage.setItem(key,prior);storage=true;}catch{}
  try { const gl=document.createElement('canvas').getContext('webgl2');webgl=!!gl;gl?.getExtension('WEBGL_lose_context')?.loseContext();}catch{}
  return {secure:isSecureContext,camera:!!navigator.mediaDevices?.getUserMedia,frameCallbacks:typeof HTMLVideoElement.prototype.requestVideoFrameCallback==='function',
    worker:typeof Worker==='function'&&typeof OffscreenCanvas!=='undefined'&&typeof createImageBitmap==='function',fullscreen:!!document.fullscreenEnabled,storage,webgl};
}
