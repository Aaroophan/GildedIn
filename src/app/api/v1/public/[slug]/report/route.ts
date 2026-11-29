import {publicReport,optionsDenied} from '@/server/moderation/http.ts';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function POST(req:Request,ctx:{params:Promise<{slug:string}>}){return publicReport(req,{form:'path',slug:(await ctx.params).slug});}
export const OPTIONS=optionsDenied;
