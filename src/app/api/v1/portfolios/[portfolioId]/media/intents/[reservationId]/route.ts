import {deleteMediaIntent,optionsDenied} from '@/server/media/http.ts';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function DELETE(req:Request,{params}:{params:Promise<{portfolioId:string;reservationId:string}>}){
  const p=await params;return deleteMediaIntent(req,p.portfolioId,p.reservationId);
}
export const OPTIONS=optionsDenied;
