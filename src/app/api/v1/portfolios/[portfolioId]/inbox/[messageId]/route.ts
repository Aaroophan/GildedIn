import {ownerInboxDetail,optionsDenied} from '@/server/engagement/http.ts';
export const runtime='nodejs';export const dynamic='force-dynamic';
type C={params:Promise<{portfolioId:string;messageId:string}>};
export async function GET(req:Request,ctx:C){const p=await ctx.params;return ownerInboxDetail(req,p.portfolioId,p.messageId);}
export async function PATCH(req:Request,ctx:C){const p=await ctx.params;return ownerInboxDetail(req,p.portfolioId,p.messageId);}
export async function DELETE(req:Request,ctx:C){const p=await ctx.params;return ownerInboxDetail(req,p.portfolioId,p.messageId);}
export const OPTIONS=optionsDenied;
