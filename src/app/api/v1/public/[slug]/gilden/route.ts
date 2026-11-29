import {publicGildenChat} from '../../../../../../server/gilden/http.ts';
import {rejectCredentialedPreflight} from '../../../../../../server/http/ingress.ts';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function POST(req:Request,{params}:{params:Promise<{slug:string}>}){
  return publicGildenChat(req,{form:'path',slug:(await params).slug});
}
export const OPTIONS=rejectCredentialedPreflight;
