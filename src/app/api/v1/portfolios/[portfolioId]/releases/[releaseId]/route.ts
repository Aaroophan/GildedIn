import {getRelease,optionsDenied} from '@/server/publication/http.ts';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(req:Request,{params}:{params:Promise<{portfolioId:string;releaseId:string}>}){return getRelease(req,(await params).portfolioId,(await params).releaseId);};export const OPTIONS=optionsDenied;
