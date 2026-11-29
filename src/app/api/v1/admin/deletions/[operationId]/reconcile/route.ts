import {reconcileDeletion,optionsDenied} from '@/server/account/lifecycle-http.ts';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function POST(req:Request,ctx:{params:Promise<{operationId:string}>}){return reconcileDeletion(req,(await ctx.params).operationId);}
export const OPTIONS=optionsDenied;
