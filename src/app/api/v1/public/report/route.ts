import {publicReport,optionsDenied} from '@/server/moderation/http.ts';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function POST(req:Request){return publicReport(req,{form:'subdomain'});}
export const OPTIONS=optionsDenied;
