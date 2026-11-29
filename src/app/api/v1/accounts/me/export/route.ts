import {exportAccount,optionsDenied} from '@/server/account/lifecycle-http.ts';
export const runtime='nodejs';export const dynamic='force-dynamic';
export const GET=exportAccount;export const OPTIONS=optionsDenied;
