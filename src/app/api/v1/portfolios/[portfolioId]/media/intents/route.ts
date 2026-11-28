import {postMediaIntent,optionsDenied} from '@/server/media/http.ts';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function POST(req:Request,{params}:{params:Promise<{portfolioId:string}>}){const p=await params;return postMediaIntent(req,p.portfolioId);}
export const OPTIONS=optionsDenied;
