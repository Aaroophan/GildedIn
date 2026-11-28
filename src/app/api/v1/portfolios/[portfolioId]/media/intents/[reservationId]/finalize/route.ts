import {postMediaFinalize,optionsDenied} from '@/server/media/http.ts';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function POST(req:Request,{params}:{params:Promise<{portfolioId:string;reservationId:string}>}){const p=await params;return postMediaFinalize(req,p.portfolioId,p.reservationId);}
export const OPTIONS=optionsDenied;
