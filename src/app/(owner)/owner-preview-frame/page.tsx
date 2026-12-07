import type {Metadata} from 'next';
import type {ReactNode} from 'react';
import {headers} from 'next/headers';
import {notFound} from 'next/navigation';
import {SemanticComposition} from '@/server/composition/semantic-renderer.tsx';
import {ownedPreviewPage} from '@/server/editor/preview-page.ts';
import type {PreviewQuery} from '@/server/editor/preview-page.ts';
export const metadata:Metadata={title:'Private draft frame',robots:{index:false,follow:false}};
export const dynamic='force-dynamic';
/** Same-origin iframe only: all ownership checks repeat, and the parent never sends private postMessages. */
export default async function PreviewFrame({searchParams}:{searchParams:Promise<PreviewQuery>}){
  const nonce=(await headers()).get('x-nonce');
  if(!nonce)notFound();
  const preview=await ownedPreviewPage(await searchParams);
  if(!preview.plan)return <main role="alert" className="gi-owner-panel">
    <h1>Preview unavailable</h1><p>This private draft has validation problems or a newer saved revision.</p>
    <ul>{preview.issues.map((item,i)=><li key={i}>{item.message}</li>)}</ul></main>;
  const extras=new Map<string,ReactNode>();
  for(const section of preview.fallbackSections)extras.set(section.sectionId,<div className="gi-public-fallback-section">
    <h2>{section.title}</h2>{section.items.length?<div className="gi-public-cards">{section.items.map(item=><article key={item.id} className="gi-public-card">
      {item.image?<img className="gi-preview-collection-image" src={`/api/v1/portfolios/${preview.portfolioId}/media/${item.image.mediaId}/file?variant=display`} alt={item.image.alt} loading="lazy"/>:null}
      <h3>{item.title}</h3>{item.summary?<p>{item.summary}</p>:null}</article>)}</div>:<p>No public-candidate entries in this section.</p>}</div>);
  return <main id="main" className="gi-private-preview-frame" aria-label="Private responsive composition">
    <SemanticComposition plan={preview.plan} basePath="" nonce={nonce} theme={preview.theme}
      sectionExtras={extras} mediaUrl={mediaId=>`/api/v1/portfolios/${preview.portfolioId}/media/${mediaId}/file?variant=display`}
      pauseMotion={preview.animations==='paused'} enableCinematic={false}/>
  </main>;
}
