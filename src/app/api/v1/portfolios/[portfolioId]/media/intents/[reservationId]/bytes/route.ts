import {putStagedBytes,optionsDenied} from '@/server/media/http.ts';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function PUT(req:Request,{params}:{params:Promise<{portfolioId:string;reservationId:string}>}){const p=await params;return putStagedBytes(req,p.portfolioId,p.reservationId);}
export const OPTIONS=optionsDenied;
