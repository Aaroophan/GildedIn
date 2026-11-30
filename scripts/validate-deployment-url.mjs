/** Never use an unvalidated deployment URL as a deploy/promotion target. */
export function validateCandidateUrl(value){
  if(typeof value!=='string'||value.length>230||!/^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(value))throw Error('unapproved-candidate-url');
  const u=new URL(value);
  if(u.username||u.password||u.port||u.search||u.hash||u.pathname!=='/'||u.hostname==='vercel.app')throw Error('unapproved-candidate-url');
  return u.origin;
}
if(process.argv[1]&&import.meta.url===new URL(`file://${process.argv[1]}`).href){
  try{validateCandidateUrl(process.env.CANDIDATE_URL);console.log('PASS: bounded staged provider deployment URL.');}
  catch{console.error('BLOCKED: staged deployment URL was not a verified provider hostname.');process.exitCode=2;}
}
