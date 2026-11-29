import type {CompilationIssue} from '../composition/types.ts';
export type PublicationCode='PUBLISH_NOT_FOUND'|'PUBLISH_FORBIDDEN'|'PUBLISH_INVALID'|'PUBLISH_CONFLICT'|
  'PUBLISH_REVISION_CONFLICT'|'IDEMPOTENCY_KEY_REUSED'|'PUBLISH_NO_CHANGE'|'PUBLISH_VALIDATION'|
  'PUBLISH_RATE_LIMIT'|'PUBLISH_BUSY'|'PUBLISH_MEDIA_UNAVAILABLE'|'PUBLISH_UNAVAILABLE';
export class PublicationDenied extends Error {
  readonly code:PublicationCode;
  readonly issues:readonly CompilationIssue[];
  constructor(code:PublicationCode,issues:readonly CompilationIssue[]=[]){
    super('The publication request could not be completed.');this.name='PublicationDenied';
    this.code=code;this.issues=issues;
  }
}
