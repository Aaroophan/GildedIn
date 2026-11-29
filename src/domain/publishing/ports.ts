/** Domain-facing publisher contract; the caller is a server-authenticated session, not a raw
 * account ID. Prepared records are never public unless the live pointer/policy authorizes them. */
import type {AuthenticatedActor} from '../identity/contracts.ts';
import type {PortfolioId,ReleaseId,OperationId} from '../../shared/domain/identifiers.ts';
import type {PublishValidationReport} from './compiler.ts';
export interface PublishIntent {
  readonly actor:AuthenticatedActor;
  readonly portfolioId:PortfolioId;
  readonly expectedDraftRevision:number;
  readonly idempotencyKey:string;
}
export type PublicationStage='received'|'preparing'|'prepared'|'activated'|'propagation_pending'|
  'completed'|'failed_retryable'|'rejected';
export interface PublishOutcome {
  readonly operationId:OperationId;
  readonly publicationState:PublicationStage;
  readonly releaseId:ReleaseId|null;
  readonly activeReleaseId:ReleaseId|null;
  readonly draftRevision:number;
  readonly retryAllowed:boolean;
}
export interface PublicationPort {
  preflight(actor:AuthenticatedActor,id:PortfolioId):Promise<PublishValidationReport>;
  publish(intent:PublishIntent):Promise<PublishOutcome>;
  status(actor:AuthenticatedActor,id:PortfolioId,operationId:OperationId):Promise<PublishOutcome>;
  reconcile(actor:AuthenticatedActor,id:PortfolioId,operationId:OperationId):Promise<PublishOutcome>;
}
