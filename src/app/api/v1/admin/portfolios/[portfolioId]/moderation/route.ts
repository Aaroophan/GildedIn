import {adminModerate,adminModerationState,optionsDenied} from '@/server/moderation/http.ts';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function POST(req:Request,ctx:{params:Promise<{portfolioId:string}>}){return adminModerate(req,(await ctx.params).portfolioId);}
export const OPTIONS=optionsDenied;

export async function GET(req:Request,ctx:{params:Promise<{portfolioId:string}>}){return adminModerationState(req,(await ctx.params).portfolioId);}
