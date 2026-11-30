/** Small SSR-first search/browse page. Each result is live-policy checked. */
import type {Metadata} from 'next';
import {PlatformShell} from '../../../ui/design/platform-shell.tsx';
import {TechnicalFrame} from '../../../ui/design/technical-frame.tsx';
import {requireTenancyRepository} from '../../../bootstrap/identity-runtime.ts';
import {loadServerEnvironment} from '../../../server/config/server.ts';
import {parseDirectoryQuery} from '../../../domain/engagement/contracts.ts';
import type {DirectoryQuery} from '../../../domain/engagement/contracts.ts';
export const dynamic='force-dynamic';
export const metadata:Metadata={title:'Browse published portfolios | GildedIn',
  description:'Search professional portfolios that their owners have chosen to list.',robots:{index:false,follow:false}};
export default async function DirectoryPage({searchParams}:{searchParams:Promise<{query?:string;tag?:string;cursor?:string}>}){
  const options=await searchParams;
  let query:DirectoryQuery={query:'',tag:'',cursor:null,limit:12};
  try{const url=new URL('https://aaroophan.dev/directory');
    for(const key of ['query','tag','cursor'] as const)if(typeof options[key]==='string')url.searchParams.set(key,options[key]!);
    query=parseDirectoryQuery(url);}catch{}
  let response:{items:{slug:string;canonicalUrl:string;title:string;roleLabel?:string;summary?:string;tags?:string[]}[];
    nextCursor:string|null;resultCountApproximate:number}={items:[],nextCursor:null,resultCountApproximate:0};
  let unavailable=false;
  try{const env=loadServerEnvironment();
    response=await (await requireTenancyRepository()).searchDirectory(env.APP_CANONICAL_ORIGIN,query);
  }catch{unavailable=true;}
  const next=new URLSearchParams();if(query.query)next.set('query',query.query);if(query.tag)next.set('tag',query.tag);
  if(response.nextCursor)next.set('cursor',response.nextCursor);
  return <PlatformShell allowCinematic={process.env.APP_EMERGENCY_DISABLE_CINEMATIC!=='true'}><main id="main" className="gi-main gi-directory-page">
    <p className="gi-eyebrow">OWNER-APPROVED / PUBLIC ONLY</p>
    <h1>Browse published portfolios</h1>
    <p>Search public, indexable portfolios whose owners explicitly chose directory discovery.
      Unlisted and unpublished sites never appear here. Results are not ranked by popularity.</p>
    <form action="/directory" method="GET" role="search" className="gi-directory-search">
      <label>Search by public name, role or description <input name="query" maxLength={60}
        defaultValue={query.query} placeholder="Software engineer"/></label>
      <label>Published topic tag (optional) <input name="tag" maxLength={40} defaultValue={query.tag}
        placeholder="typescript"/></label>
      <button type="submit">Search portfolios</button>
    </form>
    {unavailable?<p role="status">Directory results are temporarily unavailable.</p>:
      !response.items.length?<p role="status">No eligible portfolios matched. Try another public term.</p>:
      <section aria-label="Directory results" className="gi-feature-grid">{response.items.map(entry=><TechnicalFrame
        key={entry.slug} as="article" className="gi-feature-card"><p className="gi-eyebrow">PUBLIC PORTFOLIO</p>
        <h2>{entry.title}</h2>{entry.roleLabel?<p><strong>{entry.roleLabel}</strong></p>:null}
        {entry.summary?<p>{entry.summary}</p>:null}
        {entry.tags?.length?<p>Topics: {entry.tags.join(' · ')}</p>:null}
        <a href={entry.canonicalUrl}>Open published portfolio</a>
      </TechnicalFrame>)}</section>}
    {response.nextCursor?<a className="gi-link-button" href={`/directory?${next.toString()}`}>More eligible portfolios</a>:null}
    <p className="gi-small-copy">Directory results reflect current policy, may be limited to a bounded candidate set,
      and are not guaranteed to include every public portfolio.</p>
  </main></PlatformShell>;
}
