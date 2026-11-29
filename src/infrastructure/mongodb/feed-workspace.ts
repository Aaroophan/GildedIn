/** One bounded feed aggregate/portfolio, with live authenticated ownership at every command.
 * Network work is synchronous, rate-limited and discarded after any concurrent config/deletion.
 * No remote call takes place on the public delivery path or during publication. */
import {randomUUID} from 'node:crypto';
import {parsePortfolioId} from '../../shared/domain/identifiers.ts';
import type {PortfolioId} from '../../shared/domain/identifiers.ts';
import type {AuthenticatedActor} from '../../domain/identity/contracts.ts';
import type {DraftRecord,ExternalFeedRecord} from '../../domain/persistence/models.ts';
import type {MongoDatabase} from './driver.ts';
import {isMongoDuplicateKey} from './driver.ts';
import type {MongoContentRepository} from './content-repository.ts';
import {boundedRemoteGet} from '../remote/safe-fetch.ts';
import type {RemoteTransport} from '../remote/safe-fetch.ts';
import {parseArticleFeed} from '../../domain/integrations/xml.ts';
import {parseFeedSource,feedUrl,parseSelectedArticles,parseGithubRepo,parseGithubMetadata,
  IntegrationDenied} from '../../domain/integrations/feed.ts';
import type {FeedSource,ArticlePreview,SelectedArticle,GitHubPublicPreview} from '../../domain/integrations/feed.ts';

const SYNC_COOLDOWN_MS=15*60_000,SYNC_LEASE_MS=45_000,MAX_CACHE=20;
const fixedId='primary';
export type FeedSummary={feedId:'primary';revision:number;source:FeedSource|null;state:string;
  lastAttemptAt?:string;lastSuccessAt?:string;lastErrorCode?:string;previews:ArticlePreview[];
  pendingReviewIds:string[];articles:SelectedArticle[];draftRevision:number;githubCache:GitHubPublicPreview[];
  githubSelected:GitHubPublicPreview[]};
export class MongoFeedWorkspace {
  private readonly db:MongoDatabase;
  private readonly content:MongoContentRepository;
  private readonly options:{now?:()=>Date;remoteEnabled?:boolean;transport?:RemoteTransport};
  constructor(db:MongoDatabase,content:MongoContentRepository,
    options:{now?:()=>Date;remoteEnabled?:boolean;transport?:RemoteTransport}={}){
    this.db=db;this.content=content;this.options=options;
  }
  private now(){return (this.options.now??(()=>new Date()))();}
  private enabled(){return this.options.remoteEnabled===true;}
  private async owned(actor:AuthenticatedActor,id:PortfolioId):Promise<DraftRecord>{
    return this.content.getOwnedEditableDraft(actor,id);
  }
  private async read(id:PortfolioId):Promise<ExternalFeedRecord|null>{
    return this.db.collection<ExternalFeedRecord>('externalFeeds').findOne({portfolioId:id,feedId:fixedId});
  }
  private freshRecord(id:PortfolioId):ExternalFeedRecord{
    return {feedId:fixedId,portfolioId:id,provider:'medium_rss',state:'disabled',revision:0,
      enabled:false,syncing:false,
      previews:[],githubCache:[],updatedAt:this.now().toISOString(),schemaVersion:1};
  }
  private async ensure(id:PortfolioId):Promise<ExternalFeedRecord>{
    const found=await this.read(id);if(found)return found;
    try{await this.db.collection<ExternalFeedRecord>('externalFeeds').insertOne(this.freshRecord(id));}
    catch(e){if(!isMongoDuplicateKey(e))throw e;}
    const created=await this.read(id);if(!created)throw new IntegrationDenied('UNAVAILABLE');return created;
  }
  private publicSummary(record:ExternalFeedRecord,draft:DraftRecord):FeedSummary{
    const ids=new Set(record.previews.map(x=>x.externalId));
    return {feedId:'primary',revision:record.revision,source:record.kind&&record.configuredSource?
      {kind:record.kind,configuredSource:record.configuredSource,enabled:record.enabled}:null,
      state:record.state,...(record.lastAttemptAt?{lastAttemptAt:record.lastAttemptAt}:{}),
      ...(record.lastSuccessAt?{lastSuccessAt:record.lastSuccessAt}:{}),
      ...(record.lastErrorCode?{lastErrorCode:record.lastErrorCode}:{}),
      previews:record.previews,
      pendingReviewIds:(draft.externalArticles??[]).filter(x=>x.source==='feed'&&!ids.has(x.externalId))
        .map(x=>x.externalId),articles:draft.externalArticles??[],draftRevision:draft.revision,
      githubCache:record.githubCache??[],githubSelected:draft.githubPublicPreviews??[]};
  }
  async get(actor:AuthenticatedActor,raw:PortfolioId):Promise<FeedSummary>{
    const id=parsePortfolioId(raw),draft=await this.owned(actor,id),record=await this.ensure(id);
    return this.publicSummary(record,draft);
  }
  async configure(actor:AuthenticatedActor,raw:PortfolioId,source:unknown,revision:number):Promise<FeedSummary>{
    const id=parsePortfolioId(raw);await this.owned(actor,id);
    if(!Number.isSafeInteger(revision)||revision<0)throw new IntegrationDenied();
    const next=parseFeedSource(source),record=await this.ensure(id);
    if(record.revision!==revision)throw new IntegrationDenied('CONFLICT');
    const changed=record.kind!==next.kind||record.configuredSource!==next.configuredSource;
    const update=await this.db.collection<ExternalFeedRecord>('externalFeeds').updateOne({portfolioId:id,
      feedId:fixedId,revision:record.revision},{$set:{kind:next.kind,configuredSource:next.configuredSource,
        enabled:next.enabled,state:next.enabled?'ready':'disabled',
        // Changed source invalidates old cache but never edits an active release or manual articles.
        previews:changed?[]:record.previews,syncing:false,updatedAt:this.now().toISOString(),
        ...(changed?{}:record.lastAttemptAt?{lastAttemptAt:record.lastAttemptAt}:{} )},
        ...(changed?{$unset:{lastErrorCode:'',lastAttemptAt:'',lastSuccessAt:'',syncLeaseUntil:''}}:{$unset:{lastErrorCode:'',syncLeaseUntil:''}}),
        $inc:{revision:1}});
    if(update.matchedCount!==1)throw new IntegrationDenied('CONFLICT');
    return this.get(actor,id);
  }
  /** A failed remote sync keeps exactly the previous safe cache. No background retries. */
  async sync(actor:AuthenticatedActor,raw:PortfolioId):Promise<{status:'updated'|'stale';itemsAccepted:number;summary:FeedSummary}>{
    const id=parsePortfolioId(raw);await this.owned(actor,id);
    const record=await this.ensure(id);
    if(!record.enabled||!record.kind||!record.configuredSource)throw new IntegrationDenied('SYNC_DISABLED');
    if(!this.enabled())throw new IntegrationDenied('SYNC_DISABLED');
    const now=this.now();
    // Allow crash recovery only after the old lease expires. A stalled invocation
    // cannot clobber a later one because every completion uses the acquired revision.
    const leaseExpired=!!record.syncLeaseUntil&&Date.parse(record.syncLeaseUntil)<=now.getTime();
    if(record.syncing&&!leaseExpired)throw new IntegrationDenied('SYNC_BUSY');
    if(record.lastAttemptAt&&now.getTime()-Date.parse(record.lastAttemptAt)<SYNC_COOLDOWN_MS)
      throw new IntegrationDenied('SYNC_THROTTLED');
    const acquired=await this.db.collection<ExternalFeedRecord>('externalFeeds').updateOne({portfolioId:id,
      feedId:fixedId,revision:record.revision,enabled:true,syncing:record.syncing},
      {$set:{syncing:true,lastAttemptAt:now.toISOString(),syncLeaseUntil:new Date(now.getTime()+SYNC_LEASE_MS).toISOString(),
        updatedAt:now.toISOString()},$inc:{revision:1}});
    if(acquired.matchedCount!==1)throw new IntegrationDenied('SYNC_BUSY');
    const filter={portfolioId:id,feedId:fixedId,revision:record.revision+1,syncing:true,
      configuredSource:record.configuredSource,enabled:true};
    try{
      const url=feedUrl({kind:record.kind,configuredSource:record.configuredSource,enabled:true});
      const body=await boundedRemoteGet(url,'xml',{transport:this.options.transport});
      const previews=parseArticleFeed(body,url).slice(0,MAX_CACHE);
      // Confirm owner still exists and is editable AFTER network response, before any persistent write.
      await this.owned(actor,id);
      const result=await this.db.collection<ExternalFeedRecord>('externalFeeds').updateOne(filter,
        {$set:{previews,syncing:false,state:'ready',lastSuccessAt:this.now().toISOString(),
          updatedAt:this.now().toISOString()},$unset:{lastErrorCode:'',syncLeaseUntil:''},$inc:{revision:1}});
      if(result.matchedCount!==1)throw new IntegrationDenied('CONFLICT');
      return {status:'updated',itemsAccepted:previews.length,summary:await this.get(actor,id)};
    }catch(e){
      if(e instanceof IntegrationDenied&&e.code==='CONFLICT')throw e;
      // The old cache is retained. An in-flight sync may not resurrect deleted/renamed owners.
      await this.owned(actor,id);
      const changed=await this.db.collection<ExternalFeedRecord>('externalFeeds').updateOne(filter,
        {$set:{syncing:false,state:'error',lastErrorCode:'REMOTE_FETCH_UNAVAILABLE',
          updatedAt:this.now().toISOString()},$unset:{syncLeaseUntil:''},$inc:{revision:1}});
      if(changed.matchedCount!==1)throw new IntegrationDenied('CONFLICT');
      return {status:'stale',itemsAccepted:0,summary:await this.get(actor,id)};
    }
  }
  /** Selected feed IDs are materialized from cached server-validated metadata, not caller JSON. */
  async review(actor:AuthenticatedActor,raw:PortfolioId,rawArticles:unknown,revision:number,mutationId:string){
    const id=parsePortfolioId(raw);await this.owned(actor,id);
    const articles=parseSelectedArticles(rawArticles),record=await this.ensure(id);
    const byId=new Map(record.previews.map(x=>[x.externalId,x]));
    const materialized=articles.map(a=>{
      if(a.source!=='feed')return a;
      const verified=byId.get(a.externalId);
      if(!verified||verified.canonicalUrl!==a.canonicalUrl)throw new IntegrationDenied('INVALID_INPUT');
      return {...verified,contentId:a.contentId,source:'feed' as const,visible:a.visible,searchEligible:a.searchEligible};
    });
    // Single authoritative draft CAS, never an active release or live feed cache pointer.
    return this.content.putExternalArticles(actor,id,materialized,revision,mutationId);
  }
  /** Review is bound to the most recent safe owner cache and saved to a draft revision. */
  async selectGithub(actor:AuthenticatedActor,raw:PortfolioId,keys:unknown,revision:number,mutationId:string){
    const id=parsePortfolioId(raw);await this.owned(actor,id);
    if(!Array.isArray(keys)||keys.length>10||keys.some(k=>typeof k!=='string'||k.length>200)||
       new Set(keys).size!==keys.length)throw new IntegrationDenied();
    const record=await this.ensure(id),map=new Map((record.githubCache??[]).map(p=>[p.repoKey,p]));
    const selections=keys.map(k=>{const preview=map.get(k);if(!preview)throw new IntegrationDenied();return preview;});
    return this.content.putGithubPreviews(actor,id,selections,revision,mutationId);
  }
  async github(actor:AuthenticatedActor,raw:PortfolioId,rawUrl:unknown):Promise<{status:'updated'|'cached'|'stale';preview:GitHubPublicPreview}>{
    const id=parsePortfolioId(raw);await this.owned(actor,id);
    const repo=parseGithubRepo(rawUrl),record=await this.ensure(id);
    const previous=(record.githubCache??[]).find(p=>p.repoKey===repo.repoKey);
    if(previous&&this.now().getTime()-Date.parse(previous.fetchedAt)<86400000)
      return {status:'cached',preview:previous};
    if(!this.enabled()){
      if(previous)return {status:'stale',preview:previous};
      throw new IntegrationDenied('SYNC_DISABLED');
    }
    if(record.lastGithubAttemptAt&&this.now().getTime()-Date.parse(record.lastGithubAttemptAt)<SYNC_COOLDOWN_MS)
      throw new IntegrationDenied('SYNC_THROTTLED');
    const now=this.now().toISOString();
    const claimed=await this.db.collection<ExternalFeedRecord>('externalFeeds').updateOne({portfolioId:id,
      feedId:fixedId,revision:record.revision},{$set:{lastGithubAttemptAt:now},$inc:{revision:1}});
    if(claimed.matchedCount!==1)throw new IntegrationDenied('SYNC_BUSY');
    try{
      const raw=await boundedRemoteGet(`https://api.github.com/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}`,
        'json',{transport:this.options.transport});
      const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw)) as unknown;
      const preview=parseGithubMetadata(data,repo,now);
      await this.owned(actor,id);
      const cache=[...(record.githubCache??[]).filter(x=>x.repoKey!==repo.repoKey),preview].slice(-10);
      const updated=await this.db.collection<ExternalFeedRecord>('externalFeeds').updateOne({portfolioId:id,
        feedId:fixedId,revision:record.revision+1},{$set:{githubCache:cache,updatedAt:now},$inc:{revision:1}});
      if(updated.matchedCount!==1)throw new IntegrationDenied('CONFLICT');
      return {status:'updated',preview};
    }catch(e){if(e instanceof IntegrationDenied&&e.code==='CONFLICT')throw e;
      if(previous)return {status:'stale',preview:previous};
      throw new IntegrationDenied('REMOTE_UNAVAILABLE');}
  }
}
