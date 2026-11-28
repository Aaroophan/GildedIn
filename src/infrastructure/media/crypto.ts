/** Server-only SHA-256 integrity and deterministic UUIDs for retry-safe media intents. */
import {createHash} from 'node:crypto';
import type {MediaId} from '../../shared/domain/identifiers.ts';
export const mediaDigest=(data:Uint8Array):string=>createHash('sha256').update(data).digest('hex');
/** Deterministic names make replays idempotent; UUIDs never grant authorization. */
export function opaqueMediaUuid(scope:string):MediaId {
  const buf=createHash('sha256').update(scope).digest().subarray(0,16);
  buf[6]=(buf[6]&0x0f)|0x40;buf[8]=(buf[8]&0x3f)|0x80;
  const hex=buf.toString('hex');return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}` as MediaId;
}
