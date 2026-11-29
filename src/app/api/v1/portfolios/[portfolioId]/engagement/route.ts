import {ownerEngagementSettings,optionsDenied} from '@/server/engagement/http.ts';
export const runtime='nodejs';export const dynamic='force-dynamic';
type C={params:Promise<{portfolioId:string}>};
export async function GET(req:Request,ctx:C){const p=await ctx.params;return ownerEngagementSettings(req,p.portfolioId);}
export async function PUT(req:Request,ctx:C){const p=await ctx.params;return ownerEngagementSettings(req,p.portfolioId);}
export const OPTIONS=optionsDenied;
