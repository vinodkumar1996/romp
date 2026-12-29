import { defineConfig } from 'vite';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

export default defineConfig({
  build: { target: 'es2022', sourcemap: true },
  server: { host: '127.0.0.1', port: 5180, strictPort: true },
  plugins: [{
    name:'romp-offline-shell',
    apply:'build',
    closeBundle(){
      // Vite writes public files first; only precache compiled JS/CSS and small app shell files.
      const files=['index.html','manifest.json','icon.svg','icon-192.png','icon-512.png',
        ...readdirSync('dist/assets').filter(f=>/\.(js|css)$/.test(f)).map(f=>'assets/'+f)]
        .filter(f=>existsSync('dist/'+f)).sort();
      const template=readFileSync('scripts/offline-sw.js','utf8');
      const hash=createHash('sha256').update(template);
      for(const f of files)hash.update(f).update(readFileSync('dist/'+f));
      const version='romp-shell-'+hash.digest('hex').slice(0,16);
      const commit=process.env.RENDER_GIT_COMMIT ?? process.env.GITHUB_SHA ?? '';
      writeFileSync('dist/health.json',JSON.stringify({status:'ok',version,commit:/^[a-f0-9]{40}$/.test(commit)?commit:null,assets:files.filter(f=>f.startsWith('assets/'))}));
      writeFileSync('dist/sw.js',template.replace("'__ROMP_CACHE__'",JSON.stringify(version)).replace('__ROMP_SHELL__',JSON.stringify(files.map(f=>'/'+f))));
    }
  }]
});
