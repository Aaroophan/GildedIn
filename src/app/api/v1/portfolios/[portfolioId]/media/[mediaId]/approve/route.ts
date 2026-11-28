import {postImageApproval,optionsDenied} from '@/server/media/http.ts';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function POST(req:Request,{params}:{params:Promise<{portfolioId:string;mediaId:string}>}){const p=await params;return postImageApproval(req,p.portfolioId,p.mediaId);}
export const OPTIONS=optionsDenied;
