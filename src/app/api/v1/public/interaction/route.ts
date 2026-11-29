import {postInteraction,optionsDenied} from '@/server/engagement/http.ts';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function POST(req:Request){return postInteraction(req,{form:'subdomain'});}
export const OPTIONS=optionsDenied;
