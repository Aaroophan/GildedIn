import {getAiSettings,putAiSettings,optionsDenied} from '../../../../../../server/gilden/owner-http.ts';
export const runtime='nodejs';export const dynamic='force-dynamic';
type C={params:Promise<{portfolioId:string}>};
export async function GET(req:Request,{params}:C){return getAiSettings(req,(await params).portfolioId);}
export async function PUT(req:Request,{params}:C){return putAiSettings(req,(await params).portfolioId);}
export const OPTIONS=optionsDenied;
