import {getOwnerSeo,putOwnerSeo,optionsDenied} from '../../../../../../../server/delivery/seo-http.ts';
interface Context{params:Promise<{portfolioId:string}>;}
export async function GET(req:Request,{params}:Context){return getOwnerSeo(req,(await params).portfolioId);}
export async function PUT(req:Request,{params}:Context){return putOwnerSeo(req,(await params).portfolioId);}
export const OPTIONS=optionsDenied;
