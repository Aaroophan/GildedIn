/** Domain-owned persistence record shapes. No Mongo driver or web framework dependencies. */
import type { AccountId, PortfolioId, ReleaseId, MediaId, OperationId } from '../../shared/domain/identifiers.ts';
import type {ArticlePreview,SelectedArticle,GitHubPublicPreview} from '../integrations/feed.ts';
import type {GildenSettings} from '../gilden/settings.ts';

export type UTC = string;
export type AccountStatus = 'active'|'suspended'|'deleting';
export interface AccountRecord {
  accountId:AccountId; status:AccountStatus; displayName:string; preferredLocale:'en';
  verifiedEmail?:string; emailVerifiedAt?:UTC; platformRoles:('user'|'admin')[];
  securityVersion:number; lastSensitiveAuthAt?:UTC; createdAt:UTC; updatedAt:UTC;
  deletingAt?:UTC; schemaVersion:1;
}
export interface ProviderIdentityRecord {
  identityId:string; accountId:AccountId; provider:'google'|'github';
  providerSubject:string; issuer:string; linkedAt:UTC; schemaVersion:1;
}
export interface SessionRecord {
  sessionId:string; accountId:AccountId; sessionLookupId:string; verifierHash:string;
  securityVersion:number; expiresAt:Date; revokedAt?:Date; createdAt:Date; schemaVersion:1;
  authenticatedAt?:Date; lastSeenAt?:Date; idleExpiresAt?:Date; absoluteExpiresAt?:Date;
  authProvider?:'google'|'github'; csrfProofHash?:string;
}
export type PortfolioStatus = 'onboarding'|'active'|'owner_disabled'|'suspended'|'deleting';
export interface PortfolioRecord {
  portfolioId:PortfolioId; ownerAccountId:AccountId; slug:string; displayHandle:string;
  status:PortfolioStatus; visibility:'public'|'unlisted'; activeReleaseId:ReleaseId|null;
  publishSequence:number; securityVersion:number; lastActivatedOperationId?:OperationId;
  releaseMaintenanceVersion?:number;
  aiAccess:{enabled:boolean; revocationVersion:number; deniedSourceIds:string[]; disabledAt?:UTC;
    settings?:GildenSettings;agreementAt?:UTC};
  publicStatisticsEnabled:boolean; contactEnabled?:boolean; directoryEnabled?:boolean; quotaSummary:{originalFileCount:number;usedBytes:number;reservedBytes:number};
  creationIdempotencyHash?:string; creationRequestFingerprint?:string;
  lastRenameRequestHash?:string; lastRenameTargetSlug?:string;
  createdAt:UTC; updatedAt:UTC; schemaVersion:1;
}
export interface SlugClaimRecord {
  slugNormalized:string; portfolioId:PortfolioId; kind:'current'|'alias'|'reserved';
  claimedAt:UTC; retiredAt?:UTC; redirectStatus?:308; schemaVersion:1;
}
/** Draft is ONE bounded document. No activeReleaseId or other control-plane fields. */
export interface DraftRecord {
  portfolioId:PortfolioId; revision:number; schemaVersion:1; rendererVersion:string;
  publicationFence?:number; draftMutationId?:string; draftMutationFingerprint?:string;
  /** Last 16 acknowledged mutation IDs; metadata only, never stored request bodies. */
  draftMutationLedger?:{clientMutationId:string;fingerprint:string;revision:number}[];
  profile:Record<string,unknown>; sections:unknown[]; collectionDefinitions:unknown[];
  contentCollections:unknown[]; nodes:unknown[]; theme:Record<string,unknown>;
  navigation:Record<string,unknown>; seo:Record<string,unknown>;
  aiApprovals:Record<string,unknown>; mediaRefs:MediaId[];
  /** Private snapshot of owner-reviewed metadata. Included only on explicit Publish. */
  externalArticles?:SelectedArticle[];
  githubPublicPreviews?:GitHubPublicPreview[];
  createdAt:UTC; updatedAt:UTC; updatedBy:AccountId;
}
export interface ReleaseRecord {
  releaseId:ReleaseId; portfolioId:PortfolioId; sequence:number;
  publicationOperationId:OperationId; createdFromDraftRevision:number; createdAt:UTC;
  schemaVersion:1; rendererVersion:string; blockRegistryVersion:string;
  serializerVersion:string; contentHash:string; canonicalPayloadBytes:number;
  payload:Record<string,unknown>; mediaRefs:MediaId[];
  searchArtifact:Record<string,unknown>; seoArtifact:Record<string,unknown>;
  manifest:{compilationVersion:string;enabledRoutes:string[];sourceContentIds:string[];warnings:string[]};
}
export type PublishStage = 'received'|'validating'|'preparing'|'prepared'|'activating'|
  'activated'|'propagation_pending'|'completed'|'failed_retryable'|'failed_terminal';
export interface PublishOperationRecord {
  operationId:OperationId; portfolioId:PortfolioId; ownerAccountId:AccountId;
  idempotencyKeyHash:string; requestFingerprint:string; draftRevision:number;
  expectedPreviousReleaseId:ReleaseId|null; stage:PublishStage;
  preparedReleaseId?:ReleaseId; activatedReleaseId?:ReleaseId;
  attemptedAt:UTC; updatedAt:UTC; finishedAt?:UTC; retryAfter?:UTC;
  errorCode?:string; attemptCount:number;
  lease?:{owner:string;until:UTC;fencingToken:number}; schemaVersion:1;
}
export type MediaState = 'intent_issued'|'uploading'|'quarantined'|'processing'|
  'ready_private'|'ready_public'|'deletion_pending'|'deleted'|'rejected';
export interface MediaRecord {
  mediaId:MediaId; portfolioId:PortfolioId; uploadedByAccountId:AccountId;
  state:MediaState; kind:'image'|'resume_pdf'; declaredMimeType:string;
  originalNameDisplay?:string; verifiedMimeType?:string; bytesOriginal?:number; sha256?:string;
  image?:{width:number;height:number;orientationApplied:boolean};
  pdf?:{parseOk:boolean;pageCount?:number;aiExtractionAllowed:boolean};
  stagingKey?:string; verifiedOriginalKey?:string;
  variants:{kind:string;objectKey:string;bytes:number;sha256:string}[];
  createdAt:UTC; verifiedAt?:UTC; publishedAt?:UTC;
  deleteRequestedAt?:UTC; rejectionCode?:string; schemaVersion:1;
  publicationFence?:number;altText?:string;decorative?:boolean;cropPreset?:'none'|'square'|'wide'|'portrait';
  focal?:{x:number;y:number};privacyErasedAt?:UTC;quotaReleasedAt?:UTC;
  /** Tombstone-side compatibility marker; immutable release documents are never rewritten. */
  privacyErasureImpact?:{releaseIds:ReleaseId[];draftReferenced:boolean};
}
export type ReservationState = 'reserved'|'capability_issued'|'finalizing'|'committed'|'released'|'expired';
export interface UploadReservationRecord {
  reservationId:string; portfolioId:PortfolioId; accountId:AccountId;
  mediaId:MediaId; intendedKind:'image'|'resume_pdf'; claimedBytes:number;
  quotaBytesReserved:number; state:ReservationState; createdAt:UTC;
  expiresAt:Date; purgeAfter?:Date; idempotencyHash:string; schemaVersion:1;
}
export interface QuotaUsage {committedBytes:number;reservedBytes:number;committedPhysicalBytes:number;
  reservedPhysicalBytes:number;committedOriginalFiles:number;reservedOriginalFiles:number;}
export interface QuotaLease {portfolioId:PortfolioId;accountId:AccountId;mediaId:MediaId;
  kind:'image'|'resume_pdf';expectedBytes:number;physicalBytes:number;expiresAt:UTC;
  state:'reserved'|'committed'|'released'|'expired';idempotencyHash:string;verifiedBytes?:number;actualPhysicalBytes?:number;}
/** Single-document authoritative admission aggregate; details in engineering/persistence/consistency.md. */
export interface MediaQuotaControlRecord {
  bucketId:'global:media';revision:number;capacityBytes:number;global:QuotaUsage;
  removedMedia?:Record<string,true>;
  portfolios:Record<string,QuotaUsage>;leases:Record<string,QuotaLease>;updatedAt:UTC;schemaVersion:1;
}
export interface AIContextRecord {contextId:string;portfolioId:PortfolioId;releaseId:ReleaseId;
  approvalPolicyVersion:number;contentHash:string;status:'preparing'|'ready'|'invalidated'|'failed';
  sources:{sourceId:string;kind:'profile'|'section'|'content_item'|'approved_document'|'faq';
  approvedText:string;citationTarget:string;sourceVersion:number;contentId?:string}[];
  compilerVersion?:'gilden-v1';createdAt:UTC;expiresAt?:Date;schemaVersion:1;}
export interface ModerationPolicyRecord {policyId:string;portfolioId:PortfolioId;
  scope:'portfolio'|'content_item'|'route'|'media'|'ai';targetId?:string;
  effect:'deny_public'|'deny_ai'|'quarantine'|'suspend';reasonCode:string;
  issuedByAdminAccountId:AccountId;active:boolean;issuedAt:UTC;liftedAt?:UTC;
  expiresAt?:Date;securityVersion:number;previousStatus?:PortfolioStatus;schemaVersion:1;}
export interface ContactMessageRecord {messageId:string;portfolioId:PortfolioId;receivedAt:UTC;
  expiresAt:Date;sender:{name:string;email:string;organization?:string};subject?:string;
  body:string;consentNoticeVersion:string;status:'new'|'read'|'flagged'|'deleted';
  antiAbuse:{decisionCode:string};submissionFingerprint?:string;schemaVersion:1;}
export interface AnalyticsDailyRecord {portfolioId:PortfolioId;day:string;
  metricKey:'page_view'|'project_click'|'outbound_click'|'ai_start'|'ai_success'|'ai_unavailable';
  targetId?:string;count:number;updatedAt:UTC;schemaVersion:1;}
export interface ExternalFeedRecord {feedId:'primary';portfolioId:PortfolioId;provider:'medium_rss';
  state:'disabled'|'ready'|'error';revision:number;kind?:'rss_url'|'medium_username';
  configuredSource?:string;enabled:boolean;syncing:boolean;syncLeaseUntil?:UTC;
  updatedAt:UTC;lastAttemptAt?:UTC;lastSuccessAt?:UTC;lastErrorCode?:string;
  lastGithubAttemptAt?:UTC;githubCache?:GitHubPublicPreview[];
  previews:ArticlePreview[];schemaVersion:1;}
export interface AbuseReportRecord {reportId:string;portfolioId:PortfolioId;
  reportedContentId?:string;publicRoute:string;kind:'visitor'|'owner_appeal';
  status:'new'|'under_review'|'resolved'|'dismissed';reasonCode:string;
  description?:string;createdAt:UTC;expiresAt:Date;reviewedAt?:UTC;
  reviewedBy?:AccountId;resolutionCode?:string;schemaVersion:1;}
export interface DeletionOperationRecord {operationId:OperationId;accountId:AccountId;
  idempotencyHash:string;stage:'requested'|'processing'|'completed'|'failed_retryable';
  checkpoint?:string;portfolioId?:PortfolioId;attemptCount:number;createdAt:UTC;
  updatedAt:UTC;finishedAt?:UTC;lastErrorCode?:string;schemaVersion:1;}
