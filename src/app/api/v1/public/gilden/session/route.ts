import {publicGildenSession} from '../../../../../../server/gilden/http.ts';
import {rejectCredentialedPreflight} from '../../../../../../server/http/ingress.ts';
export const runtime='nodejs';export const dynamic='force-dynamic';
export const GET=(req:Request)=>publicGildenSession(req,{form:'subdomain'});
export const OPTIONS=rejectCredentialedPreflight;
