import {ownerInboxExport,optionsDenied} from '@/server/engagement/http.ts';
export const runtime='nodejs';export const dynamic='force-dynamic';
type C={params:Promise<{portfolioId:string;messageId:string}>};
export async function GET(req:Request,ctx:C){const p=await ctx.params;return ownerInboxExport(req,p.portfolioId,p.messageId);}
export const OPTIONS=optionsDenied;
