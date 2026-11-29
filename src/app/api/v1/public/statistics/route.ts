import {publicStats,optionsDenied} from '@/server/engagement/http.ts';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(req:Request){return publicStats(req,{form:'subdomain'});}
export const OPTIONS=optionsDenied;
