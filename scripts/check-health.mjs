// Verify the deployed shell and generated release manifest, without user data or credentials.
import assert from 'node:assert/strict';
const base = new URL(process.argv[2] || 'http://127.0.0.1:4173');
async function fetchPath(path){
  const response=await fetch(new URL(path,base),{cache:'no-store',signal:AbortSignal.timeout(15000)});
  assert.ok(response.ok,`${path}: HTTP ${response.status}`);
  return response;
}
const health=await (await fetchPath('/health.json')).json();
assert.equal(health.status,'ok');
assert.match(health.version,/^romp-shell-[a-f0-9]{16}$/);
if(process.env.EXPECTED_COMMIT)assert.equal(health.commit,process.env.EXPECTED_COMMIT);
assert.ok(Array.isArray(health.assets)&&health.assets.length>2);
const index=await (await fetchPath('/')).text();
assert.match(index,/<title>Romp/);
for(const path of health.assets){
  assert.match(path,/^assets\/[\w.-]+\.(js|css)$/);
  const response=await fetchPath('/'+path);
  assert.doesNotMatch(response.headers.get('content-type')||'',/text\/html/i);
  await response.arrayBuffer();
}
const sw=await (await fetchPath('/sw.js')).text();assert.ok(sw.includes(health.version));
console.log('Healthy release:',health.version,health.commit??'(commit not provided)',health.assets.length,'compiled assets');
