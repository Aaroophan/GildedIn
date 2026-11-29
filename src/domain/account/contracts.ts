/** Cross-layer failure vocabulary for confidential account export and deletion. */
export class AccountLifecycleDenied extends Error {
  readonly code:'NOT_FOUND'|'REAUTH_REQUIRED'|'CONFLICT'|'UNAVAILABLE'|'INVALID_INPUT'|'EXPORT_LIMIT';
  constructor(code:AccountLifecycleDenied['code']){super(code);this.name='AccountLifecycleDenied';this.code=code;}
}
