import {postContact,optionsDenied} from '@/server/engagement/http.ts';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function POST(req:Request,ctx:{params:Promise<{slug:string}>}){return postContact(req,{form:'path',slug:(await ctx.params).slug});}
export const OPTIONS=optionsDenied;
