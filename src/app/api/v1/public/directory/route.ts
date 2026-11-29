import {getDirectory} from '@/server/engagement/directory-http.ts';
export const runtime='nodejs';export const dynamic='force-dynamic';
export const GET=getDirectory;
export const OPTIONS=()=>new Response(null,{status:403,headers:{'Cache-Control':'no-store'}});
