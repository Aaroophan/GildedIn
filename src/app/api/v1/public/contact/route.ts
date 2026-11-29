import {postContact,optionsDenied} from '@/server/engagement/http.ts';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function POST(req:Request){return postContact(req,{form:'subdomain'});}
export const OPTIONS=optionsDenied;
