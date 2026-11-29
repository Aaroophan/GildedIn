import {restore,optionsDenied} from '@/server/publication/http.ts';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function POST(req:Request,{params}:{params:Promise<{portfolioId:string;releaseId:string}>}){return restore(req,(await params).portfolioId,(await params).releaseId);};export const OPTIONS=optionsDenied;
