import {putReviewedArticles,optionsDenied} from '../../../../../../../server/integrations/http.ts';
export const runtime='nodejs';
interface Context{params:Promise<{portfolioId:string}>;}
export async function PUT(req:Request,{params}:Context){return putReviewedArticles(req,(await params).portfolioId);}
export const OPTIONS=optionsDenied;
