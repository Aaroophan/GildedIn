import {adminResolve,optionsDenied} from '@/server/moderation/http.ts';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function POST(req:Request,ctx:{params:Promise<{reportId:string}>}){return adminResolve(req,(await ctx.params).reportId);}
export const OPTIONS=optionsDenied;
