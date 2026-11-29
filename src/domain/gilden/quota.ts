/** All quotas must be admitted atomically BEFORE any provider call, on a shared backend.
 * No in-process fallback; a failed counter store denies instead of giving free generations. */
export const GILDEN_QUOTAS=Object.freeze({visitorPerDay:15,coarseIpPerDay:60,
  portfolioPerMonth:200,globalPerDay:100,maxSimultaneous:4,maxOutputCharacters:1800});
export interface QuotaAdmission {release():Promise<void>;}
export interface GildenQuotaPort {
  admit(input:{visitorKey:string;coarseIpKey:string;portfolioId:string;requestId:string;
    now:Date;monthlyLimit:number;globalLimit:number}):Promise<QuotaAdmission|null>;
  summary(portfolioId:string,now:Date):Promise<{monthlyUsed:number;monthlyLimit:number}|null>;
}
export interface GildenModelResult {answer:string;sourceIds:string[];finishReason:'complete'|'unknown';}
export interface GildenModelPort {
  generate(input:{message:string;conversation:readonly {role:'user'|'assistant';content:string}[];
    sources:readonly {sourceId:string;approvedText:string}[];tone:'professional'|'friendly'|'concise';
    signal:AbortSignal}):Promise<GildenModelResult>;
}
