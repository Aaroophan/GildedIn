import {publicStats,optionsDenied} from '@/server/engagement/http.ts';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(req:Request,ctx:{params:Promise<{slug:string}>}){return publicStats(req,{form:'path',slug:(await ctx.params).slug});}
export const OPTIONS=optionsDenied;
