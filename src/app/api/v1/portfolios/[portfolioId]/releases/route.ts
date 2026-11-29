import {getReleases,optionsDenied} from '@/server/publication/http.ts';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(req:Request,{params}:{params:Promise<{portfolioId:string}>}){return getReleases(req,(await params).portfolioId);};export const OPTIONS=optionsDenied;
