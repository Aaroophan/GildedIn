/** Tiny, deterministic XML serializers. Inputs are verified canonical server URLs only. */
import {parseCanonicalSlug} from '../../shared/domain/validation.ts';
const xml=(s:string)=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;')
  .replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
export function sitemapXml(entries:readonly {url:string;modified?:string}[],canonicalOrigin:string):string{
  const origin=new URL(canonicalOrigin);
  if(!['https:','http:'].includes(origin.protocol)||origin.username||origin.password||origin.pathname!=='/'||
    origin.search||origin.hash)throw new Error('INVALID_CANONICAL_ORIGIN');
  const seen=new Set<string>(),rows:string[]=[];
  for(const entry of entries.slice(0,2500)){
    let url:URL;try{url=new URL(entry.url);}catch{continue;}
    if(url.origin!==origin.origin||url.username||url.password||url.search||url.hash||
      !/^\/[a-z0-9-]{3,30}(?:\/(?:projects(?:\/[a-z0-9-]{3,30})?|experience|references))?$/.test(url.pathname))continue;
    try{parseCanonicalSlug(url.pathname.split('/')[1]);}catch{continue;}
    if(seen.has(url.href))continue;seen.add(url.href);
    const last=entry.modified&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(entry.modified)?
      `<lastmod>${xml(entry.modified.slice(0,10))}</lastmod>`:'';
    rows.push(`<url><loc>${xml(url.href)}</loc>${last}</url>`);
  }
  return '<?xml version="1.0" encoding="UTF-8"?>\n'+
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${rows.join('')}</urlset>`;
}
export function robotsText(canonicalOrigin:string,hostType:'apex'|'tenant-host'):string{
  const origin=new URL(canonicalOrigin);
  if(!['https:','http:'].includes(origin.protocol)||origin.username||origin.password||origin.pathname!=='/'||
    origin.search||origin.hash)throw new Error('INVALID_CANONICAL_ORIGIN');
  // Subdomain aliases are link-accessible but deliberately not independently indexed.
  if(hostType==='tenant-host')return 'User-agent: *\nDisallow: /\n';
  return 'User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /dashboard/\nDisallow: /login\n'+
    'Disallow: /owner-preview-frame\nDisallow: /_tenant/\n'+
    `Sitemap: ${origin.origin}/sitemap.xml\n`;
}
