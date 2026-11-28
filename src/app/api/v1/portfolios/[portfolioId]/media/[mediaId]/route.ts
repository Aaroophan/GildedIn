import {deleteOwnedMedia,optionsDenied} from '@/server/media/http.ts';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function DELETE(req:Request,{params}:{params:Promise<{portfolioId:string;mediaId:string}>}){const p=await params;return deleteOwnedMedia(req,p.portfolioId,p.mediaId);}
export const OPTIONS=optionsDenied;
