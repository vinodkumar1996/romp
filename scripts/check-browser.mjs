import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';
const type=process.env.BROWSER==='webkit'?webkit:chromium;
const browser=await type.launch({headless:true});
const base=process.env.APP_URL||'http://127.0.0.1:4173';
try {
  const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
  const page=await ctx.newPage();
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/?sim');
  const click=async name=>page.getByRole('button',{name,exact:true}).click();
  await click('Device setup');await page.getByRole('heading',{name:'Device setup'}).waitFor();
  await page.getByText('Secure connection',{exact:true}).waitFor();
  assert.ok(await page.getByRole('button',{name:'Open game library'}).isDisabled());
  await click('Start simulation');await click('Open game library');
  await page.getByRole('heading',{name:'Game library'}).waitFor();
  await click('Training & cups');await page.getByRole('heading',{name:'Guided tutorials'}).waitFor();
  await page.getByRole('button',{name:/Beacon Reach/}).click();
  await page.getByRole('button',{name:'20s',exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'20s',exact:true}).getAttribute('aria-pressed'),'true');
  await click('Adaptive difficulty');await click('Start practice');
  await page.getByRole('button',{name:'Pause',exact:true}).waitFor();
  await click('Pause');await page.getByRole('heading',{name:'Paused'}).waitFor();
  await click('Keep playing');
  await page.getByRole('button',{name:'Play again',exact:true}).waitFor({timeout:45000});
  await page.getByRole('button',{name:/Home/}).click();
  await click('Training & cups');
  const row=page.getByRole('row').filter({hasText:'Beacon Reach'});
  assert.equal(await row.getByRole('cell').nth(1).textContent(),'1');
  assert.deepEqual(errors,[]);
  await ctx.close();
  // Permission error injection in an isolated browser test, never on a real user's device.
  const denied=await browser.newContext();
  await denied.addInitScript(()=>{
    Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async()=>{throw new DOMException('test denial','NotAllowedError');}}});
    Object.defineProperty(HTMLVideoElement.prototype,'requestVideoFrameCallback',{configurable:true,value:undefined});
  });
  const p=await denied.newPage();await p.goto(base+'/');
  await p.getByRole('button',{name:'Device setup',exact:true}).click();
  await p.getByText('Compatible animation-frame fallback',{exact:true}).waitFor();
  await p.getByRole('button',{name:'Connect camera',exact:true}).click();
  await p.getByRole('alert').filter({hasText:'Camera permission denied'}).waitFor();
  assert.ok(await p.getByRole('button',{name:'Connect camera',exact:true}).isEnabled());
  await denied.close();
  console.log(type.name(), 'mobile setup, full practice round, persistence, pause/resume and camera denial passed');
} finally {await browser.close();}
