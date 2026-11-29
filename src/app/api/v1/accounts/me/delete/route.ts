import {deleteAccount,optionsDenied} from '@/server/account/lifecycle-http.ts';
export const runtime='nodejs';export const dynamic='force-dynamic';
export const POST=deleteAccount;export const OPTIONS=optionsDenied;
