/** Archive/build invariant: no duplicate Next.js filesystem metadata or route handlers. */
import {existsSync,readFileSync} from 'node:fs';
import {resolve} from 'node:path';
const root=resolve(import.meta.dirname,'..','src','app');
for(const [metadata,handler] of [
  ['robots.ts','robots.txt/route.ts'],['robots.js','robots.txt/route.js'],
  ['sitemap.ts','sitemap.xml/route.ts'],['sitemap.js','sitemap.xml/route.js'],
]){
  if(existsSync(resolve(root,metadata))&&existsSync(resolve(root,handler)))
    throw new Error(`ROUTE_COLLISION: ${metadata} conflicts with ${handler}`);
}
if(!existsSync(resolve(root,'robots.txt/route.ts')))
  throw new Error('Missing live host-aware /robots.txt handler');
if(!readFileSync(resolve(root,'robots.txt/route.ts'),'utf8').includes('crawlerRobots'))
  throw new Error('/robots.txt handler must apply live host policy');
if(!existsSync(resolve(root,'sitemap.xml/route.ts')))
  throw new Error('Missing live /sitemap.xml handler');
console.log('PASS: one robots route and one sitemap route; no metadata overlap.');
