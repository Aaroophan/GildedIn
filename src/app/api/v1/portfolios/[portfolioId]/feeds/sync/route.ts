import {postSync,optionsDenied} from '../../../../../../../server/integrations/http.ts';
export const runtime='nodejs';
interface Context{params:Promise<{portfolioId:string}>;}
export async function POST(req:Request,{params}:Context){return postSync(req,(await params).portfolioId);}
export const OPTIONS=optionsDenied;
