import {adminModerate,optionsDenied} from '@/server/moderation/http.ts';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function POST(req:Request,ctx:{params:Promise<{portfolioId:string;contentId:string}>}){const p=await ctx.params;return adminModerate(req,p.portfolioId,p.contentId);}
export const OPTIONS=optionsDenied;
