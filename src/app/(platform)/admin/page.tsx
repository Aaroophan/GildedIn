import {notFound} from 'next/navigation';
import {requireOwnerPage} from '@/server/owner/context.ts';
import {requireModerationWorkspace} from '@/bootstrap/identity-runtime.ts';
import AdminConsole from '@/ui/admin/console.tsx';
export const dynamic='force-dynamic';
export const metadata={title:'Restricted administration',robots:{index:false,follow:false}};
export default async function AdminPage(){
  const {actor}=await requireOwnerPage();
  try{await (await requireModerationWorkspace()).requireAdmin(actor,'status');}catch{notFound();}
  return <main className="gi-owner-main gi-main" id="main"><p className="gi-eyebrow">RESTRICTED / PLATFORM GOVERNANCE</p>
    <h1>Administration &amp; safety</h1><p>All administrative data is scoped to approved capabilities. Review, audit and live
      moderation remain separate from owner draft content.</p><AdminConsole/></main>;
}
