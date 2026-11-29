import {getFeeds,putFeeds,optionsDenied} from '../../../../../../server/integrations/http.ts';
export const runtime='nodejs';
interface Context{params:Promise<{portfolioId:string}>;}
export async function GET(req:Request,{params}:Context){return getFeeds(req,(await params).portfolioId);}
export async function PUT(req:Request,{params}:Context){return putFeeds(req,(await params).portfolioId);}
export const OPTIONS=optionsDenied;
