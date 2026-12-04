/** Read-only Next.js route invariant. Release archives must not contain obsolete metadata. */
import {existsSync,readFileSync} from 'node:fs';
import {resolve} from 'node:path';
const root=resolve(import.meta.dirname,'..','src','app');
const extensions=['ts','tsx','js','jsx'];
for(const [stem,segment] of [['robots','robots.txt'],['sitemap','sitemap.xml']]){
  const metadata=extensions.map(ext=>`${stem}.${ext}`).filter(p=>existsSync(resolve(root,p)));
  const handlers=extensions.map(ext=>`${segment}/route.${ext}`).filter(p=>existsSync(resolve(root,p)));
  if(metadata.length&&handlers.length)
    throw new Error(`ROUTE_COLLISION: ${metadata.join(', ')} conflicts with ${handlers.join(', ')}. `+
      'Do not extract a ZIP over old sources without removing obsolete files. Run npm run repair:routing.');
  if(handlers.length!==1)
    throw new Error(`ROUTE_CONTRACT: expected exactly one ${segment}/route handler, found ${handlers.length}`);
  if(metadata.length)
    throw new Error(`ROUTE_CONTRACT: unexpected ${stem} metadata file`);
}
if(!existsSync(resolve(root,'robots.txt/route.ts')))
  throw new Error('Missing live host-aware /robots.txt handler');
if(!readFileSync(resolve(root,'robots.txt/route.ts'),'utf8').includes('crawlerRobots'))
  throw new Error('/robots.txt handler must apply live host policy');
if(!existsSync(resolve(root,'sitemap.xml/route.ts')))
  throw new Error('Missing live /sitemap.xml handler');
console.log('PASS: one robots route and one sitemap route; no metadata overlap.');
