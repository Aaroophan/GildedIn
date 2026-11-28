import type {Metadata} from 'next';
import {redirect} from 'next/navigation';
import {requireOwnerPage} from '@/server/owner/context.ts';
import {requireMediaWorkspace} from '@/bootstrap/identity-runtime.ts';
import MediaLibrary from '@/ui/owner/media-library.tsx';
export const dynamic='force-dynamic';
export const metadata:Metadata={title:'Private media library',robots:{index:false,follow:false}};
export default async function MediaPage(){
  const {actor,portfolio}=await requireOwnerPage();
  if(!portfolio)redirect('/dashboard/onboarding');
  let initial:Awaited<ReturnType<Awaited<ReturnType<typeof requireMediaWorkspace>>['list']>>|null=null;
  let unavailable=false;
  try{initial=await (await requireMediaWorkspace()).list(actor,portfolio.portfolioId);}catch{unavailable=true;}
  return <main id="main" className="gi-owner-main gi-media-page">
    <p className="gi-eyebrow">OWNER WORKSPACE / PRIVATE MEDIA</p><h1>Images & résumé PDFs</h1>
    <p>Uploads start in private staging. Verified files stay private until you explicitly approve
      an image for potential publication. Approval never publishes your portfolio.</p>
    {initial?<MediaLibrary portfolioId={portfolio.portfolioId} initial={initial}/>:<section className="gi-owner-panel" role="status">
      <h2>Storage is unavailable</h2><p>{unavailable?'The local media provider is disabled or its configuration could not be verified.':
        'The media library is temporarily unavailable.'} No file has been accepted.</p>
      <p>Production upload and public delivery remain disabled until independent free-tier, private staging,
        safe processing, physical quota and deletion evidence is approved.</p>
      <a href="/dashboard">Back to dashboard</a></section>}
  </main>;
}
