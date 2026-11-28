import {getReleasedMediaBytes,optionsDenied} from '@/server/media/http.ts';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(req:Request,{params}:{params:Promise<{slug:string;mediaId:string}>}){
  const p=await params;return getReleasedMediaBytes(req,p.slug,p.mediaId);
}
export const OPTIONS=optionsDenied;
