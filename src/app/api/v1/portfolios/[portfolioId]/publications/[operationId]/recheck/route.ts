import {recheck,optionsDenied} from '@/server/publication/http.ts';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function POST(req:Request,{params}:{params:Promise<{portfolioId:string;operationId:string}>}){return recheck(req,(await params).portfolioId,(await params).operationId);};export const OPTIONS=optionsDenied;
