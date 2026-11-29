import type {Metadata} from 'next';
import {publicPage,publicPageMetadata} from '@/server/tenancy/page.tsx';
export const runtime='nodejs';export const dynamic='force-dynamic';export const revalidate=0;
export async function generateMetadata({params}:{params:Promise<{slug:string;rest:string[]}>}):Promise<Metadata>{
  return publicPageMetadata({...await params,form:'path'});
}
export default async function PortfolioDetail({params,searchParams}:{params:Promise<{slug:string;rest:string[]}>;searchParams:Promise<{q?:string;category?:string}>}){
  const p=await searchParams;return publicPage({...await params,form:'path',query:p.q,category:p.category});
}
