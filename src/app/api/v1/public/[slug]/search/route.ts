import {publicPortfolioSearch} from '@/server/tenancy/artifact-http.ts';
export const runtime='nodejs';export const dynamic='force-dynamic';export const revalidate=0;
export async function GET(req:Request,{params}:{params:Promise<{slug:string}>}){
  return publicPortfolioSearch(req,(await params).slug);
}
