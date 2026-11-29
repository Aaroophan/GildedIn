import {getStatus,optionsDenied} from '@/server/publication/http.ts';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(req:Request,{params}:{params:Promise<{portfolioId:string;operationId:string}>}){return getStatus(req,(await params).portfolioId,(await params).operationId);};export const OPTIONS=optionsDenied;
