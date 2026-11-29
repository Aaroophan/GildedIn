/** Owner-only historical release view. Immutable release is NOT a public URL or a draft. */
import type {Metadata} from 'next';
import {headers} from 'next/headers';
import {notFound} from 'next/navigation';
import {requireOwnerPage} from '@/server/owner/context.ts';
import {requirePublicationWorkspace} from '@/bootstrap/identity-runtime.ts';
import {SemanticComposition} from '@/server/composition/semantic-renderer.tsx';
import {parseDesignTheme} from '@/domain/design/theme.ts';
import type {SemanticRenderPlan} from '@/domain/composition/types.ts';
import type {PortfolioId,ReleaseId} from '@/shared/domain/identifiers.ts';
export const metadata:Metadata={title:'Private historical release review',robots:{index:false,follow:false}};
export const dynamic='force-dynamic';
export const fetchCache='force-no-store';
export default async function HistoricalRelease({params}:{params:Promise<{portfolioId:string;releaseId:string}>}){
  const {portfolioId,releaseId}=await params;
  const {actor,portfolio}=await requireOwnerPage();
  if(!portfolio||portfolio.portfolioId!==portfolioId||!['active','onboarding'].includes(portfolio.status))notFound();
  const nonce=(await headers()).get('x-nonce');if(!nonce)notFound();
  let release;
  try{release=await (await requirePublicationWorkspace()).release(actor,portfolioId as PortfolioId,releaseId as ReleaseId);}
  catch{notFound();}
  if(!release||!release.payload.composition||!release.payload.theme)notFound();
  const plan=release.payload.composition as SemanticRenderPlan;
  let theme;try{theme=parseDesignTheme(release.payload.theme);}catch{notFound();}
  return <main id="main" className="gi-owner-main gi-protected-preview">
    <p className="gi-eyebrow">OWNER-ONLY / IMMUTABLE RELEASE</p>
    <h1>Historical release {release.sequence}</h1>
    <p>Prepared from saved draft revision {release.createdFromDraftRevision}. This private historical view cannot change the active release.
      Restoring creates a new private draft and requires a separate explicit Publish action.</p>
    <p><a className="gi-button gi-button-secondary" href="/dashboard/tools/publishing">Back to publications</a></p>
    <div className="gi-protected-preview-viewport" aria-label="Read-only historical release">
      <SemanticComposition plan={plan} nonce={nonce} basePath="" pauseMotion={true}
        theme={theme} enableCinematic={false} mediaUrl={mediaId=>
          `/api/v1/portfolios/${portfolioId}/media/${mediaId}/file?variant=display`}/>
    </div>
    <p className="gi-small-copy">Historical release content is owner-only. Previously erased or restricted media may be unavailable. This view is not a public or shareable preview link.</p>
  </main>;
}
