import {adminReportDetail,optionsDenied} from '@/server/moderation/http.ts';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(req:Request,ctx:{params:Promise<{reportId:string}>}){return adminReportDetail(req,(await ctx.params).reportId);}
export const OPTIONS=optionsDenied;
