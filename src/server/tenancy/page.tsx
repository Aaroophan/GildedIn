/** Issue 14: server-first public delivery. Every read passes the live tenancy/moderation gate.
 * No account session, draft repository, editor canvas or arbitrary user HTML is imported. */
import {cache} from 'react';
import type {ReactNode} from 'react';
import {headers} from 'next/headers';
import {notFound,permanentRedirect} from 'next/navigation';
import type {Metadata} from 'next';
import {resolveServerPublicPage} from './public.ts';
import type {PublicRouteResult} from '../../domain/tenancy/ports.ts';
import type {PublicContent,PublicItem} from '../../domain/delivery/public-artifacts.ts';
import {publicContentFromRelease,findInPublicSearch} from '../../domain/delivery/public-artifacts.ts';
import {readOwnerTheme} from '../../domain/design/theme.ts';
import {parseRichText} from '../../domain/content/rich-text.ts';
import {SemanticComposition,renderRichText} from '../composition/semantic-renderer.tsx';
import {TechnicalFrame} from '../../ui/design/technical-frame.tsx';
import {OGGridBackdrop,ogCaseId} from '../../ui/design/og-grid-backdrop.tsx';
import {OGTechCorners} from '../../ui/design/og-tech-corners.tsx';
import {ThemeScope} from '../../ui/design/theme-scope.tsx';
import {MotionProvider} from '../../ui/design/motion-settings.tsx';
import {OGCursorTechCorners} from '../../ui/design/og-cursor-corners.tsx';
import {IntroHeading} from '../../ui/design/intro.tsx';
import {GalleryLightbox} from '../../ui/delivery/gallery-lightbox.tsx';
import {ConsentVideoEmbed} from '../../ui/delivery/consent-video-embed.tsx';
import {parseEmbed} from '../../domain/integrations/feed.ts';
import GildenWidget from '../../ui/gilden/widget.tsx';
import {publicGildenWidgetSettings} from '../gilden/available.ts';
import ContactForm from '../../ui/delivery/contact-form.tsx';
import ReportPortfolio from '../../ui/delivery/report-portfolio.tsx';
import InteractionTracker from '../../ui/delivery/interaction-tracker.tsx';
import {requireEngagementWorkspace} from '../../bootstrap/identity-runtime.ts';
import {loadServerEnvironment} from '../config/server.ts';

interface PageOptions {slug:string;rest?:string[];form:'path'|'subdomain';query?:string;category?:string;}
type Allowed=Extract<PublicRouteResult,{kind:'allowed'}>;
/** React request-local cache shares one verified release snapshot between metadata and HTML.
 * Its lifetime is one request: it MUST NEVER become a persistent authorization cache. */
const resolvePage=cache(async(slug:string,path:string,form:'path'|'subdomain'):Promise<PublicRouteResult>=>{
  const h=await headers();
  return resolveServerPublicPage({slug,path,form,host:h.get('host'),forwardedHost:h.get('x-forwarded-host'),
    forwardedProto:h.get('x-forwarded-proto')});
});
function safePath(options:PageOptions):string|null{
  if(options.rest?.length &&(options.rest.length>4||options.rest.some(x=>typeof x!=='string')))return null;
  return options.rest?.length?`/${options.rest.join('/')}`:'/';
}
async function load(options:PageOptions):Promise<PublicRouteResult>{
  const path=safePath(options);return path?resolvePage(options.slug,path,options.form):{kind:'not_found'};
}
const safeText=(value:unknown,max=250):string=>typeof value==='string'&&value.length<=max&&
  !/[\u0000-\u001f\u007f]/.test(value)?value:'';
const pageHref=(r:Allowed,form:PageOptions['form'],path:string):string=>
  form==='subdomain'?path:`/${r.slug}${path==='/'?'':path}`;
function loadContent(r:Allowed):PublicContent{
  return publicContentFromRelease(r.release,{contentIds:r.suppressedContentIds,routes:r.suppressedRoutes,
    mediaIds:r.suppressedMediaIds});
}
function itemAtRoute(model:PublicContent,r:Allowed):PublicItem|null{
  if(r.route.kind!=='project-detail')return null;
  return model.items.find(i=>i.kind==='projects'&&i.slug===r.route.slug&&
    r.release.manifest.enabledRoutes.includes(`/projects/${i.slug}`))??null;
}
function canIndex(r:Allowed){return r.robots==='index'&&r.visibility==='public';}
export async function publicPageMetadata(options:PageOptions):Promise<Metadata>{
  const result=await load(options);
  if(result.kind!=='allowed')return {title:'Page not available',robots:{index:false,follow:false}};
  try{
    const model=loadContent(result),item=itemAtRoute(model,result);
    if(result.route.kind==='project-detail'&&!item) return {title:'Not found',robots:{index:false,follow:false}};
    const publishedTitle=safeText(result.release.seoArtifact.title,160);
    const publishedDescription=safeText(result.release.seoArtifact.description,300);
    const title=item?`${item.title} | ${model.profile.displayName}`.slice(0,160):
      result.route.kind==='root'?(publishedTitle||model.profile.displayName):
      `${result.route.kind==='search'?'Search':result.route.kind==='projects'?'Projects':
        result.route.kind==='experience'?'Experience':'References'} | ${model.profile.displayName}`;
    const description=item?(item.summary||publishedDescription):publishedDescription||model.profile.introduction;
    const indexable=canIndex(result)&&result.route.kind!=='search';
    const origin=new URL(result.canonicalUrl).origin;
    const og=item?
      (typeof (result.release.seoArtifact.projectOg as Record<string,unknown>|undefined)?.[item.slug??'']==='string'?
        `${origin}/api/v1/public/og/${result.slug}/${item.slug}`:null):
      (typeof result.release.seoArtifact.ogSvg==='string'?`${origin}/api/v1/public/og/${result.slug}`:null);
    return {title,description,alternates:{canonical:result.canonicalUrl},
      robots:{index:indexable,follow:indexable,noarchive:!indexable},
      openGraph:{title,description,url:result.canonicalUrl,type:item?'article':'profile',
        ...(og?{images:[{url:og,width:1200,height:630,alt:`Portfolio preview for ${model.profile.displayName}`}] }: {})},
      twitter:{card:og?'summary_large_image':'summary',title,description,...(og?{images:[og]}:{})}};
  }catch{return {title:'Page unavailable',robots:{index:false,follow:false}};}
}
function stableJson(value:unknown){return JSON.stringify(value).replace(/</g,'\\u003c').replace(/>/g,'\\u003e')
  .replace(/&/g,'\\u0026').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');}
function structuredData(result:Allowed,model:PublicContent,item:PublicItem|null,nonce:string):ReactNode{
  if(!canIndex(result)||result.route.kind==='search')return null;
  const profile={ '@context':'https://schema.org','@type':item?'CreativeWork':'ProfilePage',
    name:item?.title??model.profile.displayName,url:result.canonicalUrl,
    description:item?.summary||model.profile.introduction,
    ...(item?{author:{'@type':'Person',name:model.profile.displayName}}:
      {mainEntity:{'@type':'Person',name:model.profile.displayName,
        ...(model.profile.identityLabel?{jobTitle:model.profile.identityLabel}:{})}})};
  return <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{__html:stableJson(profile)}}/>;
}
function safeUrl(value:unknown):string|null{
  if(typeof value!=='string'||value.length>2048)return null;
  try{const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash||
    /(?:^localhost$|\.(?:localhost|local|internal|test)$|^\d+(?:\.\d+){3}$|:)/i.test(u.hostname))return null;
    return u.href;
  }catch{return null;}
}
function mediaPath(r:Allowed,id:string){return `/api/v1/public/media/${r.slug}/${id}?variant=display`;}
function ProjectGallery({item,model,result}:{item:PublicItem;model:PublicContent;result:Allowed}){
  const gallery=Array.isArray(item.fields.gallery)?item.fields.gallery:[];
  const images=gallery.slice(0,10).flatMap((v,i)=>{
    if(!v||typeof v!=='object'||Array.isArray(v)||!('mediaId' in v)||typeof v.mediaId!=='string')return [];
    const media=model.media.get(v.mediaId);
    if(!media)return [];
    const caption='caption' in v?safeText(v.caption,200):'';
    return [{key:`${media.mediaId}-${i}`,url:mediaPath(result,media.mediaId),alt:media.alt,
      decorative:media.decorative,caption,width:media.width,height:media.height}];
  });
  return images.length?<GalleryLightbox images={images}/>:null;
}
function DetailFields({item,result,model,form}:{item:PublicItem;result:Allowed;model:PublicContent;form:PageOptions['form']}){
  const fields=item.fields;
  const chapters=['problem','architecture','implementation','challenges','results','lessons'] as const;
  const extras=chapters.filter(k=>fields[k]!==undefined);
  const technologies=Array.isArray(fields.technologies)?fields.technologies.filter((v):v is string=>
    typeof v==='string'&&v.length<100):[];
  const links=[{key:'source_url',label:'Source code'},{key:'demo_url',label:'Live demo'}]
    .map(x=>({...x,url:safeUrl(fields[x.key])})).filter(x=>x.url);
  return <>
    <dl className="gi-public-facts">
      {safeText(fields.role,160)?<div><dt>Role</dt><dd>{safeText(fields.role,160)}</dd></div>:null}
      {safeText(fields.started_on,20)?<div><dt>Started</dt><dd>{safeText(fields.started_on,20)}</dd></div>:null}
      {safeText(fields.ended_on,20)?<div><dt>Completed</dt><dd>{safeText(fields.ended_on,20)}</dd></div>:null}
      {technologies.length?<div><dt>Technologies</dt><dd>{technologies.join(' · ')}</dd></div>:null}
    </dl>
    {links.length?<div className="gi-public-externals">{links.map(x=><a key={x.key} href={x.url!}
      rel="noopener noreferrer" target="_blank">{x.label} <span aria-hidden="true">↗</span></a>)}</div>:null}
    {model.githubPreviews.filter(p=>p.canonicalUrl===fields.source_url).map(p=><aside
      key={p.repoKey} className="gi-public-detail-section" aria-label="Public GitHub repository metadata">
      <h2>Public repository</h2><p><strong>{p.title}</strong>{p.language?` · ${p.language}`:''}</p>
      {p.description?<p>{p.description}</p>:null}
      <p><a href={p.canonicalUrl} rel="noopener noreferrer external" target="_blank">Visit source on GitHub</a></p>
    </aside>)}
    {extras.map(key=>{
      const label=key[0].toUpperCase()+key.slice(1),value=fields[key];let content:ReactNode=null;
      try{
        if(value&&typeof value==='object'&&!Array.isArray(value))
          content=renderRichText(parseRichText(value),{basePath:form==='subdomain'?'':`/${result.slug}`,
            mediaUrl:id=>model.mediaIds.has(id)?mediaPath(result,id):null});
        else if(typeof value==='string'&&value.length<=10000)content=<p>{value}</p>;
      }catch{content=null;}
      return content?<section key={key} className="gi-public-detail-section"><h2>{label}</h2>{content}</section>:null;
    })}
    {typeof fields.video_url==='string'?<SafeProjectVideo url={fields.video_url}/>:null}
    <ProjectGallery item={item} model={model} result={result}/>
  </>;
}
function SafeProjectVideo({url}:{url:string}){
  try{return <ConsentVideoEmbed preview={parseEmbed({url,title:'Project video'})}/>;}catch{return null;}
}
function BlogCards({model}:{model:PublicContent}){
  return <div className="gi-public-cards">{model.articles.length?model.articles.map(a=><TechnicalFrame
    key={a.contentId} as="article" className="gi-public-card" intensity="subtle">
    <p className="gi-public-categories">{a.source==='manual'?'Owner selected':'Feed preview'} · {a.sourceLabel}</p>
    <h3>{a.title}</h3>{a.publishedAt?<time dateTime={a.publishedAt}>{a.publishedAt.slice(0,10)}</time>:null}
    {a.excerpt?<p>{a.excerpt}</p>:null}
    <a href={a.canonicalUrl} target="_blank" rel="noopener noreferrer external">
      Read original article <span aria-hidden="true">↗</span></a>
  </TechnicalFrame>):<p className="gi-public-muted">No reviewed articles have been published.</p>}</div>;
}
function ItemCards({items,result,form}:{items:readonly PublicItem[];result:Allowed;form:PageOptions['form']}):ReactNode{
  if(!items.length)return <p className="gi-public-muted">No published entries are available in this section.</p>;
  return <div className="gi-public-cards">{items.map(item=>{
    const path=item.kind==='projects'&&item.slug?`/projects/${item.slug}`:null;
    const hasRoute=path&&result.release.manifest.enabledRoutes.includes(path)&&!result.suppressedRoutes.includes(path);
    return <TechnicalFrame key={item.contentId} as="article" className="gi-public-card" intensity="subtle">
      {item.categories.length?<p className="gi-public-categories">{item.categories.join(' / ')}</p>:null}
      <h3>{item.title||'Published entry'}</h3>
      {item.summary?<p>{item.summary}</p>:null}
      {hasRoute?<a href={pageHref(result,form,path!)} aria-label={`Read case study: ${item.title}`}>
        Read case study <span aria-hidden="true">→</span></a>:null}
    </TechnicalFrame>;
  })}</div>;
}
function PublicNav({result,model,form}:{result:Allowed;model:PublicContent;form:PageOptions['form']}){
  const routes=result.release.manifest.enabledRoutes.filter(p=>['/projects','/experience','/references'].includes(p)&&
    !result.suppressedRoutes.includes(p));
  const labels:Record<string,string>={'/projects':'Projects','/experience':'Experience','/references':'References'};
  const labelsSeen=new Map<string,number>();
  return <header className="gi-public-header">
    <a className="gi-public-wordmark" href={pageHref(result,form,'/')} aria-label={`${model.profile.displayName} - Home`}>
      <span className="gi-public-mark" aria-hidden="true">⌁</span>{model.profile.displayName}</a>
    <nav aria-label="Portfolio navigation"><ul>
      <li><a href={pageHref(result,form,'/')}>Home</a></li>
      {model.sections.filter(s=>s.type!=='hero').map(s=>{
        const count=(labelsSeen.get(s.navigationLabel)??0)+1;labelsSeen.set(s.navigationLabel,count);
        return <li key={s.sectionId}><a href={`${pageHref(result,form,'/')}#${s.anchor}`}>
          {s.navigationLabel}{count>1?` ${count}`:''}</a></li>;
      })}
      {routes.map(path=><li key={path}><a href={pageHref(result,form,path)}>{labels[path]}</a></li>)}
      {result.release.manifest.enabledRoutes.includes('/search')?<li><a href={pageHref(result,form,'/search')}>Search</a></li>:null}
      {result.contactEnabled?<li><a href={`${pageHref(result,form,'/')}#gi-contact`}>Contact</a></li>:null}
    </ul></nav>
  </header>;
}
function SearchForm({result,form,query=''}:{result:Allowed;form:PageOptions['form'];query?:string}){
  return <form className="gi-public-search-form" method="get" action={pageHref(result,form,'/search')} role="search">
    <label htmlFor="gi-portfolio-search">Search this portfolio</label>
    <div><input id="gi-portfolio-search" type="search" name="q" minLength={1} maxLength={100}
      placeholder="Projects, skills, experience…" defaultValue={query} autoComplete="off"/>
      <button type="submit">Search</button></div>
  </form>;
}
export async function publicPage(options:PageOptions){
  const result=await load(options);
  if(result.kind==='redirect')permanentRedirect(result.location);
  if(result.kind!=='allowed'){notFound();throw new Error('UNAVAILABLE_PUBLIC_ROUTE');}
  let model:PublicContent;
  try{model=loadContent(result);}catch{notFound();throw new Error('INVALID_PUBLIC_RELEASE');}
  const item=itemAtRoute(model,result);
  if(result.route.kind==='project-detail'&&!item)notFound();
  const h=await headers(),nonce=h.get('x-nonce');if(!nonce)notFound();
  const basePath=options.form==='subdomain'?'':`/${result.slug}`;
  const theme=readOwnerTheme(result.release.payload.theme);
  const gildenSettings=await publicGildenWidgetSettings(result);
  const root=result.route.kind==='root';
  let publicStats:{from:string;to:string;approximate:boolean;metrics:Record<string,number>}|null=null;
  try{if(root&&result.publicStatisticsEnabled){
    publicStats=await (await requireEngagementWorkspace()).publicStatistics(result,30);
  }}catch{/* Optional counters must never block published HTML. */}
  let analyticsEnabled=false,turnstileSiteKey:undefined|string;
  try{const env=loadServerEnvironment();analyticsEnabled=env.FEATURE_ANALYTICS_PLATFORM==='on'&&
    env.APP_ANALYTICS_PRIVACY_VERIFIED==='true'&&env.APP_REDIS_QUOTA_VERIFIED==='true'&&
    env.APP_TRUSTED_IP_HEADER_VERIFIED==='true'&&env.APP_ZERO_CHARGE_APPROVED==='true';
    if(env.APP_TURNSTILE_HOST_VERIFIED==='true'&&env.TURNSTILE_SITE_KEY&&env.TURNSTILE_SECRET_KEY)
      turnstileSiteKey=env.TURNSTILE_SITE_KEY;
  }catch{/* Feature off until environment attested. */}
  const interactionEndpoint=options.form==='subdomain'?'/api/v1/public/interaction':`/api/v1/public/${result.slug}/interaction`;
  const contactEndpoint=options.form==='subdomain'?'/api/v1/public/contact':`/api/v1/public/${result.slug}/contact`;
  const reportEndpoint=options.form==='subdomain'?'/api/v1/public/report':`/api/v1/public/${result.slug}/report`;
  const publishedProjects=model.items.filter(x=>x.kind==='projects'&&x.slug&&
    result.release.manifest.enabledRoutes.includes(`/projects/${x.slug}`)).slice(0,20)
    .map(x=>({slug:x.slug!,contentId:x.contentId}));
  const approvedExternal=[...new Set([...model.items.flatMap(x=>Object.entries(x.fields)
    .filter(([k,v])=>(k.endsWith('_url')||k==='url')&&typeof v==='string').map(([,v])=>v as string)),
    ...model.articles.map(x=>x.canonicalUrl),...model.githubPreviews.map(x=>x.canonicalUrl)])].slice(0,60);

  const extras=new Map<string,ReactNode>();
  for(const s of model.sections){
    if(!s.hasVisualNodes&&s.type!=='hero'&&s.type!=='blog'){
      const items=model.items.filter(i=>i.kind===s.type);
      extras.set(s.sectionId,<div className="gi-public-fallback-section" key={s.sectionId}>
        <h2>{s.title}</h2>{items.length?<ItemCards items={items} result={result} form={options.form}/>:
          <p className="gi-public-muted">No published entries in this section.</p>}</div>);
    }
  }
  const hasSemanticH1=model.plan.sections.some(s=>s.nodes.some(n=>n.role==='h1'));
  const pageItems=result.route.kind==='projects'?model.items.filter(x=>x.kind==='projects'):
    result.route.kind==='experience'?model.items.filter(x=>x.kind==='experience'):
    result.route.kind==='references'?model.items.filter(x=>x.kind==='references'):[];
  const selectedCategory=options.category&&options.category.length<=80?options.category:null;
  const filteredItems=selectedCategory?pageItems.filter(i=>i.categories.includes(selectedCategory)):pageItems;
  const categories=[...new Set(pageItems.flatMap(i=>i.categories))].slice(0,40);
  const query=typeof options.query==='string'?options.query:'';
  const matches=result.route.kind==='search'?findInPublicSearch(model.searchIndex,query,20):[];
  return <ThemeScope theme={theme} className="gi-public-portfolio">
    <OGGridBackdrop section="PUBLISHED_PORTFOLIO" subject={model.profile.displayName}/>
    {structuredData(result,model,item,nonce)}
    <MotionProvider defaultMotion={theme.defaultMotion}><OGCursorTechCorners/>
    <a className="gi-public-skip" href="#gi-public-content">Skip to portfolio content</a>
    <PublicNav result={result} model={model} form={options.form}/>
    <main id="main" className="gi-public-content" data-release-id={result.release.releaseId}>
      <div id="gi-public-content" tabIndex={-1}/>
      {root?<>
        <div className="gi-public-hero-intro">
          <OGTechCorners width={25} height={25} padding={2} intensity="standard"/>
          <span className="gi-public-case-file">CASE_FILE_#: {ogCaseId(model.profile.displayName)}</span>
          <span className="gi-eyebrow">Portfolio / {model.profile.identityLabel}</span>
          {hasSemanticH1?<p className="gi-public-og-display-name" aria-hidden="true">{model.profile.displayName}</p>:
            <IntroHeading title={model.profile.displayName}/>}
          <p>{model.profile.introduction}</p>
          {result.visibility==='unlisted'?<p className="gi-public-unlisted">Unlisted - viewable by anyone with the link.</p>:null}
        </div>
        <SemanticComposition plan={model.plan} nonce={nonce} basePath={basePath} theme={theme}
          sectionExtras={extras} mediaUrl={id=>model.mediaIds.has(id)?mediaPath(result,id):null}
          enableCinematic={process.env.APP_EMERGENCY_DISABLE_CINEMATIC!=='true'}/>
        {model.sections.some(s=>s.type==='blog')?<section aria-labelledby="gi-blog-title" className="gi-public-directory">
          <p className="gi-eyebrow">External writing / Released links</p>
          <h2 id="gi-blog-title">Writing & articles</h2>
          <p className="gi-public-muted">Summaries only. Articles open at their original publishers.</p>
          <BlogCards model={model}/>
        </section>:null}
        {Array.isArray(result.release.payload.gildenFaqs)&&result.release.payload.gildenFaqs.length>0?
          <section id="gilden-faq" aria-labelledby="gi-gilden-faq-title" className="gi-public-directory">
            <h2 id="gi-gilden-faq-title">Published questions &amp; answers</h2>
            <dl>{(result.release.payload.gildenFaqs as unknown[]).slice(0,6).flatMap((row,i)=>{
              if(!row||typeof row!=='object'||Array.isArray(row))return [];
              const v=row as Record<string,unknown>;
              if(v.approved!==true||typeof v.question!=='string'||typeof v.answer!=='string'||
                v.question.length>180||v.answer.length>700)return [];
              return [<div key={i}><dt><strong>{v.question}</strong></dt><dd>{v.answer}</dd></div>];
            })}</dl>
          </section>:null}
        {result.release.manifest.enabledRoutes.includes('/search')?<SearchForm result={result} form={options.form}/>:null}
      </>:null}
      {result.route.kind==='project-detail'&&item?<article className="gi-public-article">
        <p className="gi-eyebrow">Published project / Case study</p>
        <p><a className="gi-public-back" href={pageHref(result,options.form,'/projects')}>← All projects</a></p>
        <h1>{item.title}</h1>{item.summary?<p className="gi-public-summary">{item.summary}</p>:null}
        <DetailFields item={item} result={result} model={model} form={options.form}/>
      </article>:null}
      {['projects','experience','references'].includes(result.route.kind)?<div className="gi-public-directory">
        <p className="gi-eyebrow">Published / {result.route.kind}</p>
        <h1>{result.route.kind==='projects'?'Projects':result.route.kind==='experience'?'Experience':'References'}</h1>
        {result.route.kind==='references'?<p className="gi-public-muted">Only explicitly approved public references are displayed.</p>:null}
        {categories.length>0?<nav aria-label="Filter published items"><ul className="gi-public-filters">
          <li><a href={pageHref(result,options.form,result.route.path)} aria-current={!selectedCategory?'page':undefined}>All</a></li>
          {categories.map(cat=><li key={cat}><a aria-current={selectedCategory===cat?'page':undefined}
            href={`${pageHref(result,options.form,result.route.path)}?category=${encodeURIComponent(cat)}`}>{cat}</a></li>)}
        </ul></nav>:null}
        <ItemCards items={filteredItems} result={result} form={options.form}/>
      </div>:null}
      {result.route.kind==='search'?<div className="gi-public-search">
        <p className="gi-eyebrow">Published / Search</p><h1>Search {model.profile.displayName}</h1>
        <SearchForm result={result} form={options.form} query={query.slice(0,100)}/>
        {query.trim()?<section aria-live="polite" aria-label="Search results">
          <p>{matches.length} results from the currently published portfolio.</p>
          <ol>{matches.map(d=><li key={d.sourceId}><a href={pageHref(result,options.form,d.route)}>{d.title}</a>
            <p>{d.text.slice(0,200)}</p></li>)}</ol>
        </section>:<p className="gi-public-muted">Search only the content the owner has published and approved for search.</p>}
      </div>:null}
      {root&&publicStats&&Object.keys(publicStats.metrics).length>0?<section className="gi-public-directory" aria-labelledby="gi-public-stats-title">
        <p className="gi-eyebrow">OWNER-APPROVED / AGGREGATE</p>
        <h2 id="gi-public-stats-title">Published activity snapshot</h2>
        <p className="gi-public-muted">Approximate recorded totals from {publicStats.from} to {publicStats.to}. Individual visitors are not tracked.</p>
        <dl className="gi-public-stats">{Object.entries(publicStats.metrics).map(([key,count])=><div key={key}>
          <dt>{key==='page_view'?'Recorded page views':key==='project_click'?'Project opens':'Outbound link activations'}</dt>
          <dd>{count.toLocaleString()}</dd></div>)}</dl>
      </section>:null}
      {root&&result.contactEnabled?<ContactForm endpoint={contactEndpoint} turnstileSiteKey={turnstileSiteKey}/>:null}
    </main>
    {analyticsEnabled?<InteractionTracker endpoint={interactionEndpoint} releaseId={result.release.releaseId}
      projectSlugs={publishedProjects} approvedExternal={approvedExternal}/>:null}
    {gildenSettings?<GildenWidget settings={gildenSettings}
      chatPath={options.form==='subdomain'?'/api/v1/public/gilden':`/api/v1/public/${result.slug}/gilden`}
      sessionPath={options.form==='subdomain'?'/api/v1/public/gilden/session':`/api/v1/public/${result.slug}/gilden/session`}/>:null}
    <footer className="gi-public-footer"><p>Published with GildedIn</p>
      <ReportPortfolio endpoint={reportEndpoint} publicRoute={result.route.path} turnstileSiteKey={turnstileSiteKey}/>
      <a href={pageHref(result,options.form,'/')}>Back to portfolio</a></footer>
    </MotionProvider>
  </ThemeScope>;
}
