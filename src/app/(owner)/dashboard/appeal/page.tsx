import {requireOwnerPage} from '@/server/owner/context.ts';
import {requireModerationWorkspace} from '@/bootstrap/identity-runtime.ts';
import OwnerAppeal from '@/ui/owner/appeal.tsx';
export const dynamic='force-dynamic';
export default async function AppealPage(){
 const {actor}=await requireOwnerPage();
 const suspended=await (await requireModerationWorkspace()).ownerSuspension(actor);
 return <main id="main" className="gi-owner-main"><p className="gi-eyebrow">OWNER / SAFETY REVIEW</p>
  <h1>Request a suspension review</h1>
  {suspended?<OwnerAppeal portfolioId={suspended.portfolioId}/>:
    <p>No suspended portfolio eligible for an appeal was found in this account.</p>}
 </main>;
}
