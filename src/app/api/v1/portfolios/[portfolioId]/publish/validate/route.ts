import {preflight,optionsDenied} from '@/server/publication/http.ts';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function POST(req:Request,{params}:{params:Promise<{portfolioId:string}>}){return preflight(req,(await params).portfolioId);};export const OPTIONS=optionsDenied;
