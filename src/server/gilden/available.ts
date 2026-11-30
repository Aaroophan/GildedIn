/** SSR public widget eligibility is a fresh optional DB read; it never publishes a draft
 * and cannot enable a provider with incomplete operator attestations. */
import {loadServerEnvironment} from '../config/server.ts';
import {requireGildenWorkspace,readVerifiedGildenContext} from '../../bootstrap/identity-runtime.ts';
import type {PublicRouteResult} from '../../domain/tenancy/ports.ts';
import {parseGildenSettings,defaultGildenSettings} from '../../domain/gilden/knowledge.ts';
import type {GildenSettings} from '../../domain/gilden/knowledge.ts';
export async function publicGildenWidgetSettings(result:PublicRouteResult):Promise<GildenSettings|null>{
  if(result.kind!=='allowed')return null;
  try{
    const env=loadServerEnvironment();
    if(env.APP_EMERGENCY_DISABLE_AI==='true'||env.FEATURE_AI_PLATFORM!=='on'||env.APP_ZERO_CHARGE_APPROVED!=='true'||
      env.APP_GROQ_ZERO_CHARGE_VERIFIED!=='true'||env.APP_GROQ_PRIVACY_VERIFIED!=='true'||
      env.APP_REDIS_QUOTA_VERIFIED!=='true'||env.APP_TRUSTED_IP_HEADER_VERIFIED!=='true'||
      !env.GROQ_API_KEY||!env.GROQ_MODEL_ID||!env.REDIS_REST_URL||!env.REDIS_REST_TOKEN)return null;
    const workspace=await requireGildenWorkspace();
    const ready=await readVerifiedGildenContext({
      portfolioId:result.portfolioId,hostResolutionVerified:true},result.release);
    if(!ready||ready.sources.some(s=>result.suppressedContentIds.includes(s.contentId??'')))return null;
    const policy=await workspace.db.collection<import('../../domain/persistence/models.ts').PortfolioRecord>('portfolios')
      .findOne({portfolioId:result.portfolioId,activeReleaseId:result.release.releaseId,
        status:'active','aiAccess.enabled':true,'aiAccess.revocationVersion':ready.approvalPolicyVersion});
    if(!policy)return null;
    return parseGildenSettings(policy.aiAccess.settings??defaultGildenSettings);
  }catch{return null;}
}
