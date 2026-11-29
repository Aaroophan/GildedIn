import {publicGildenChat} from '../../../../../server/gilden/http.ts';
import {rejectCredentialedPreflight} from '../../../../../server/http/ingress.ts';
export const runtime='nodejs';export const dynamic='force-dynamic';
export const POST=(req:Request)=>publicGildenChat(req,{form:'subdomain'});
export const OPTIONS=rejectCredentialedPreflight;
