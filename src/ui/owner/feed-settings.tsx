'use client';
/** One primary feed and manual article fallback. All updates require owner CSRF + CAS. */
import {useCallback,useEffect,useState} from 'react';
import {ownerRequest,OwnerRequestError} from './request.ts';
type Preview={externalId:string;title:string;excerpt:string;canonicalUrl:string;publishedAt?:string;sourceLabel:string};
type Article=Preview&{contentId:string;source:'feed'|'manual';visible:boolean;searchEligible:boolean};
type Source={kind:'rss_url'|'medium_username';configuredSource:string;enabled:boolean};
type Github={repoKey:string;title:string;description:string;language?:string;canonicalUrl:string;fetchedAt:string};
type Summary={revision:number;source:Source|null;state:string;previews:Preview[];articles:Article[];
  pendingReviewIds:string[];draftRevision:number;lastSuccessAt?:string;lastErrorCode?:string;githubCache:Github[];githubSelected:Github[]};
const emptyManual={title:'',excerpt:'',url:'',date:''};
function externalId(){return crypto.randomUUID().replace(/-/g,'').repeat(2);}
export default function FeedSettings({portfolioId}:{portfolioId:string}){
  const endpoint=`/api/v1/portfolios/${portfolioId}/feeds`;
  const [data,setData]=useState<Summary|null>(null),[source,setSource]=useState<Source>({kind:'rss_url',configuredSource:'',enabled:true});
  const [articles,setArticles]=useState<Article[]>([]),[manual,setManual]=useState(emptyManual),[repoUrl,setRepoUrl]=useState('');
  const [github,setGithub]=useState<Github|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  const load=useCallback(async()=>{try{
    const response=await fetch(endpoint,{cache:'no-store',credentials:'same-origin'});
    if(!response.ok)throw new OwnerRequestError(response.status);
    const next=await response.json() as Summary;
    setData(next);setSource(next.source??{kind:'rss_url',configuredSource:'',enabled:true});
    setArticles(next.articles);setMessage('');
  }catch{setMessage('Could not load feed settings. Check your sign-in and try reloading.');}},[endpoint]);
  useEffect(()=>{void load();},[load]);
  const run=async(action:()=>Promise<void>)=>{setBusy(true);setMessage('');try{await action();}
    catch(e){setMessage(e instanceof OwnerRequestError&&e.status===409?
      'Another change was saved. Reload the latest revision and review your changes.':
      'The operation was not completed. Previously published content has not changed.');}
    finally{setBusy(false);}};
  const configure=()=>run(async()=>{if(!data)return;
    await ownerRequest(endpoint,'PUT',{source},{'If-Match':`"feed-${data.revision}"`});
    await load();setMessage('Feed configuration saved privately. Automatic fetching requires verified network egress.');
  });
  const sync=()=>run(async()=>{
    const result=await ownerRequest<{status:'updated'|'stale';summary:Summary}>(`${endpoint}/sync`,'POST',{mode:'refresh'});
    setData(result.summary);setArticles(result.summary.articles);
    setMessage(result.status==='stale'?'Remote feed unavailable; the last safe previews were retained.':
      'Fetched metadata only. Review and save individual articles before publishing.');
  });
  const addFeed=(p:Preview)=>{if(articles.some(a=>a.canonicalUrl===p.canonicalUrl)||articles.length>=20)return;
    setArticles(old=>[...old,{...p,contentId:crypto.randomUUID(),source:'feed',visible:true,searchEligible:true}]);
  };
  const addManual=()=>{if(articles.length>=20||!manual.title.trim()||!manual.url.trim()){setMessage('Provide a title and HTTPS URL (20 links maximum).');return;}
    if(articles.some(a=>a.canonicalUrl===manual.url.trim())){setMessage('That article is already selected.');return;}
    let publishedAt:string|undefined;
    if(manual.date){const date=new Date(`${manual.date}T00:00:00Z`);if(!Number.isFinite(date.getTime()))return;
      publishedAt=date.toISOString();}
    setArticles(old=>[...old,{contentId:crypto.randomUUID(),externalId:externalId(),source:'manual',
      title:manual.title.trim(),excerpt:manual.excerpt.trim(),canonicalUrl:manual.url.trim(),
      sourceLabel:'Owner provided',visible:true,searchEligible:true,...(publishedAt?{publishedAt}:{})}]);
    setManual(emptyManual);setMessage('Manual entry added to your unsaved selection. Save the draft next.');
  };
  const save=()=>run(async()=>{if(!data)return;
    const saved=await ownerRequest<{revision:number;articles:Article[]}>(`${endpoint}/articles`,'PUT',
      {articles},{'If-Match':`"rev-${data.draftRevision}"`,'X-Client-Mutation-Id':crypto.randomUUID()});
    setData(d=>d?{...d,draftRevision:saved.revision,articles:saved.articles}:d);
    setArticles(saved.articles);setMessage('Saved to private draft. Publish a new release to update Blog cards.');
  });
  const selectGithub=()=>run(async()=>{
    if(!data||!github)return;
    const keys=[...new Set([...(data.githubSelected??[]).map(p=>p.repoKey),github.repoKey])].slice(0,10);
    const result=await ownerRequest<{revision:number;selected:Github[]}>(`${endpoint}/github-selection`,
      'PUT',{repoKeys:keys},{'If-Match':`"rev-${data.draftRevision}"`,'X-Client-Mutation-Id':crypto.randomUUID()});
    setData(d=>d?{...d,draftRevision:result.revision,githubSelected:result.selected}:d);
    setMessage('Public repository metadata saved to the private draft. It will appear only for an approved published project source URL.');
  });
  const githubPreview=()=>run(async()=>{
    const result=await ownerRequest<{status:string;preview:Github}>(`${endpoint}/github-preview`,'POST',{repoUrl});
    setGithub(result.preview);setMessage(result.status==='stale'?'Cached public repository metadata. Edit project details manually if needed.':
      'Public repository preview loaded. Only public metadata is shown; no GitHub login scopes were used.');
  });
  return <div className="gi-feed-workspace">
    <section className="gi-owner-panel" aria-labelledby="gi-feed-heading"><h2 id="gi-feed-heading">One primary Medium or RSS feed</h2>
      <p>Configure one public source. No article bodies are copied; a feed outage never changes the active release.</p>
      <fieldset disabled={busy||!data}>
        <label htmlFor="gi-feed-kind">Source type</label>
        <select id="gi-feed-kind" value={source.kind} onChange={e=>setSource(s=>({...s,kind:e.target.value as Source['kind'],configuredSource:''}))}>
          <option value="rss_url">Public HTTPS RSS/Atom URL</option><option value="medium_username">Medium username</option>
        </select>
        <label htmlFor="gi-feed-value">{source.kind==='medium_username'?'Medium username':'Feed URL'}</label>
        <input id="gi-feed-value" maxLength={2048} value={source.configuredSource}
          placeholder={source.kind==='medium_username'?'username':'https://site.example.org/feed.xml'}
          onChange={e=>setSource(s=>({...s,configuredSource:e.target.value}))}/>
        <label><input type="checkbox" checked={source.enabled} onChange={e=>setSource(s=>({...s,enabled:e.target.checked}))}/>Enable feed configuration</label>
      </fieldset>
      <div className="gi-seo-actions"><button type="button" disabled={busy||!data} onClick={()=>void configure()}>Save feed source</button>
        <button type="button" disabled={busy||!data||!data.source?.enabled} onClick={()=>void sync()}>Refresh safe previews</button>
        <button type="button" disabled={busy} onClick={()=>void load()}>Reload latest</button></div>
      {data?<p>Feed: {data.state}. {data.lastSuccessAt?`Last successful refresh: ${data.lastSuccessAt}. `:''}
        {data.lastErrorCode?`Last safe error: ${data.lastErrorCode}.`:''}</p>:<p role="status">Loading feed settings…</p>}
      <p>Remote fetch is unavailable unless verified pinned network egress is explicitly enabled. Manual links work without it.</p>
    </section>
    <section className="gi-owner-panel" aria-labelledby="gi-feed-previews"><h2 id="gi-feed-previews">Available feed previews</h2>
      {data?.previews.length?data.previews.map(p=><article key={p.externalId} className="gi-feed-entry">
        <strong>{p.title}</strong><p>{p.excerpt}</p><p>{p.sourceLabel} · {p.publishedAt?.slice(0,10)??'Date unknown'}</p>
        <a href={p.canonicalUrl} target="_blank" rel="noopener noreferrer">Original article</a>{' '}
        <button type="button" disabled={busy||articles.length>=20||articles.some(a=>a.canonicalUrl===p.canonicalUrl)}
          onClick={()=>addFeed(p)}>Review &amp; select</button>
      </article>):<p>No cached feed previews. Add manual links below.</p>}
      {data?.pendingReviewIds.length?<p role="status">{data.pendingReviewIds.length} selected feed item(s) are no longer in the last successful feed snapshot. Review them; no published links were automatically removed.</p>:null}
    </section>
    <section className="gi-owner-panel" aria-labelledby="gi-manual-article"><h2 id="gi-manual-article">Add an article manually</h2>
      <p>Manual entries are maintained by you and do not require fetching any third-party page.</p>
      <fieldset disabled={busy}>
        <label htmlFor="gi-article-title">Title</label><input id="gi-article-title" maxLength={160} value={manual.title}
          onChange={e=>setManual(m=>({...m,title:e.target.value}))}/>
        <label htmlFor="gi-article-url">Original HTTPS article URL</label><input id="gi-article-url" type="url" maxLength={2048}
          value={manual.url} onChange={e=>setManual(m=>({...m,url:e.target.value}))}/>
        <label htmlFor="gi-article-excerpt">Short owner-written excerpt (maximum 500 characters)</label>
        <textarea id="gi-article-excerpt" rows={3} maxLength={500} value={manual.excerpt}
          onChange={e=>setManual(m=>({...m,excerpt:e.target.value}))}/>
        <label htmlFor="gi-article-date">Publication date (optional)</label>
        <input id="gi-article-date" type="date" value={manual.date} onChange={e=>setManual(m=>({...m,date:e.target.value}))}/>
      </fieldset><button type="button" disabled={busy||articles.length>=20} onClick={addManual}>Add to selection</button>
    </section>
    <section className="gi-owner-panel" aria-labelledby="gi-selected-articles"><h2 id="gi-selected-articles">Selected draft articles ({articles.length}/20)</h2>
      <p>Only selected and visible entries enter your next published release. Hiding an item does not remove an existing published release until you publish again.</p>
      <ol>{articles.map(a=><li key={a.contentId} className="gi-feed-entry"><strong>{a.title}</strong> <small>{a.source}</small>
        <div><label><input type="checkbox" checked={a.visible} onChange={e=>setArticles(arr=>arr.map(x=>x.contentId===a.contentId?{...x,visible:e.target.checked}:x))}/>Show after publish</label>
          <label><input type="checkbox" checked={a.searchEligible} onChange={e=>setArticles(arr=>arr.map(x=>x.contentId===a.contentId?{...x,searchEligible:e.target.checked}:x))}/>Allow portfolio search</label>
          <button type="button" disabled={busy} onClick={()=>setArticles(arr=>arr.filter(x=>x.contentId!==a.contentId))}>Remove from draft selection</button></div>
      </li>)}</ol><button type="button" disabled={busy||!data} onClick={()=>void save()}>Save selected articles to draft</button>
    </section>
    <section className="gi-owner-panel" aria-labelledby="gi-github-public"><h2 id="gi-github-public">Optional public GitHub repository preview</h2>
      <p>Only public repository name, description, language and URL are requested. No OAuth repository permissions are used. Public project fields can always be maintained manually.</p>
      <label htmlFor="gi-github-url">Public repository URL</label>
      <input id="gi-github-url" type="url" maxLength={2048} value={repoUrl} placeholder="https://github.com/owner/repo"
        onChange={e=>setRepoUrl(e.target.value)}/>{' '}
      <button type="button" disabled={busy||!repoUrl.trim()} onClick={()=>void githubPreview()}>Get public metadata</button>
      {github?<article className="gi-feed-entry"><h3>{github.title}</h3><p>{github.description}</p>
        <p>{github.language??'Language unspecified'} · {github.fetchedAt}</p><a target="_blank" rel="noopener noreferrer"
          href={github.canonicalUrl}>Visit public repository</a>{' '}
          <button type="button" disabled={busy||data?.githubSelected?.some(p=>p.repoKey===github.repoKey)}
            onClick={()=>void selectGithub()}>Select metadata for next publication</button></article>:null}
      {data?.githubSelected?.length?<p>Selected public repositories: {data.githubSelected.map(x=>x.repoKey).join(', ')}</p>:null}
    </section>
    {message?<p role="status" className="gi-owner-panel">{message}</p>:null}
  </div>;
}
