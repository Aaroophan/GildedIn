/** Pure orchestration of public Gilden admission. Adapter implementations may be injected
 * in tests; no actor/session/prompt/visitor message is persisted by this service. */
import type {GildenQuotaPort,GildenModelPort,QuotaAdmission} from './quota.ts';
import type {KnowledgeSource} from './knowledge.ts';
import {validCitationSources,GildenDenied} from './knowledge.ts';
export interface LiveGildenView {releaseId:string;policyVersion:number;slug:string;
  sources:KnowledgeSource[];tone:'professional'|'friendly'|'concise';
  suppressedContentIds:string[];suppressedRoutes:string[];}
export interface GildenRequest {message:string;conversation:{role:'user'|'assistant';content:string}[];
  visitorKey:string;coarseIpKey:string;portfolioId:string;requestId:string;signal:AbortSignal;
  now:Date;monthlyLimit:number;globalLimit:number;}
export interface GildenReply {answer:string;citations:{sourceId:string;label:string;url:string}[];
  finishReason:'complete'|'unknown';releaseId:string;quotaCounted:true;}
export class GildenConversationService {
  private readonly live:()=>Promise<LiveGildenView|null>;
  private readonly quota:GildenQuotaPort;private readonly model:GildenModelPort;
  constructor(live:()=>Promise<LiveGildenView|null>,quota:GildenQuotaPort,model:GildenModelPort){
    this.live=live;this.quota=quota;this.model=model;}
  private async mustMatch(current:LiveGildenView){
    const next=await this.live();
    if(!next||next.releaseId!==current.releaseId||next.policyVersion!==current.policyVersion||
      next.sources.length!==current.sources.length||
      next.sources.some((s,i)=>s.sourceId!==current.sources[i].sourceId||s.approvedText!==current.sources[i].approvedText))
      throw new GildenDenied('REVOKED');
    return next;
  }
  async start(input:GildenRequest):Promise<{reply:GildenReply;lease:QuotaAdmission;stillAllowed:()=>Promise<boolean>}>{
    const current=await this.live();if(!current)throw new GildenDenied('DISABLED');
    let lease:QuotaAdmission;
    try{
      const admitted=await this.quota.admit({visitorKey:input.visitorKey,coarseIpKey:input.coarseIpKey,
        portfolioId:input.portfolioId,requestId:input.requestId,now:input.now,
        monthlyLimit:input.monthlyLimit,globalLimit:input.globalLimit});
      if(!admitted)throw new GildenDenied('LIMIT_REACHED');lease=admitted;
    }catch(e){if(e instanceof GildenDenied)throw e;throw new GildenDenied('UNAVAILABLE');}
    try{
      const fresh=await this.mustMatch(current);
      if(input.signal.aborted)throw new GildenDenied('REVOKED');
      // While an upstream inference is running, cancel it if the live policy vanishes.
      // The model adapter must attach this signal to its outbound HTTP request. A policy
      // outage is also a revoke; old model output must never be delivered as a fallback.
      const monitored=new AbortController();
      const abort=()=>monitored.abort();input.signal.addEventListener('abort',abort,{once:true});
      let checking=false,stopped=false;
      const poll=setInterval(()=>{if(checking||stopped)return;checking=true;
        void this.mustMatch(current).catch(abort).finally(()=>{checking=false;});},750);
      let proposed;
      try{
        proposed=await this.model.generate({message:input.message,conversation:input.conversation,
          tone:fresh.tone,sources:fresh.sources.map(s=>({sourceId:s.sourceId,approvedText:s.approvedText})),
          signal:AbortSignal.any([input.signal,monitored.signal])});
        if(monitored.signal.aborted||input.signal.aborted)throw new GildenDenied('REVOKED');
      }catch(error){if(monitored.signal.aborted||input.signal.aborted)throw new GildenDenied('REVOKED');throw error;}
      finally{stopped=true;clearInterval(poll);input.signal.removeEventListener('abort',abort);}

      const latest=await this.mustMatch(current);
      if(input.signal.aborted)throw new GildenDenied('REVOKED');
      const citations=validCitationSources(proposed.sourceIds,latest.sources,latest.slug,
        latest.suppressedContentIds,latest.suppressedRoutes);
      const grounded=citations.length>0&&proposed.finishReason==='complete';
      const reply:GildenReply={answer:grounded?proposed.answer:'I do not have approved information about that yet.',
        citations:grounded?citations:[],finishReason:grounded?'complete':'unknown',
        releaseId:current.releaseId,quotaCounted:true};
      return {reply,lease,stillAllowed:async()=>{try{await this.mustMatch(current);return !input.signal.aborted;}catch{return false;}}};
    }catch(e){await lease.release();throw e;}
  }
}
