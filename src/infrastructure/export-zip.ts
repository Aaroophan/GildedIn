/** Pure deterministic ZIP writer (STORED, no decompression ambiguity). Caller already bounds byte count.
 * No third-party compression libraries, no archive traversal, no local temporary archive. */
import {createHash} from 'node:crypto';
const enc=new TextEncoder();
const MAX_ENTRIES=64,MAX_TOTAL=20*1024*1024;
const crcTable=Array.from({length:256},(_,i)=>{
 let n=i;for(let j=0;j<8;j++)n=(n&1)?0xedb88320^(n>>>1):n>>>1;return n>>>0;
});
function crc32(bytes:Uint8Array):number{let n=0xffffffff;for(const b of bytes)n=crcTable[(n^b)&255]^(n>>>8);return (n^0xffffffff)>>>0;}
export function archiveSha256(bytes:Uint8Array):string{return createHash('sha256').update(bytes).digest('hex');}
export type ArchiveEntry={path:string;bytes:Uint8Array};
export function writePortableZip(entries:readonly ArchiveEntry[]):Uint8Array{
 if(entries.length<1||entries.length>MAX_ENTRIES)throw Error('EXPORT_LIMIT');
 const seen=new Set<string>();let total=0;const locals:Buffer[]=[],centrals:Buffer[]=[];let offset=0;
 for(const {path,bytes} of entries){
  if(!/^[a-z0-9][a-z0-9_.-]*(?:\/[a-z0-9][a-z0-9_.-]*)*$/.test(path)||
    path.split('/').some(p=>p==='.'||p==='..')||seen.has(path)||bytes.length>MAX_TOTAL)throw Error('EXPORT_INVALID_PATH');
  seen.add(path);total+=bytes.length;if(total>MAX_TOTAL)throw Error('EXPORT_LIMIT');
  const filename=Buffer.from(enc.encode(path)),body=Buffer.from(bytes),crc=crc32(bytes);
  const local=Buffer.alloc(30+filename.length);local.writeUInt32LE(0x04034b50,0);
  local.writeUInt16LE(20,4);local.writeUInt16LE(0x0800,6); // UTF-8, no data descriptor
  local.writeUInt16LE(0,8);local.writeUInt32LE(crc,14);
  local.writeUInt32LE(bytes.length,18);local.writeUInt32LE(bytes.length,22);
  local.writeUInt16LE(filename.length,26);filename.copy(local,30);
  locals.push(local,body);
  const central=Buffer.alloc(46+filename.length);central.writeUInt32LE(0x02014b50,0);
  central.writeUInt16LE(20,4);central.writeUInt16LE(20,6);central.writeUInt16LE(0x0800,8);
  central.writeUInt32LE(crc,16);central.writeUInt32LE(bytes.length,20);central.writeUInt32LE(bytes.length,24);
  central.writeUInt16LE(filename.length,28);central.writeUInt32LE(offset,42);filename.copy(central,46);
  centrals.push(central);offset+=local.length+body.length;
 }
 const directoryLength=centrals.reduce((a,b)=>a+b.length,0),end=Buffer.alloc(22);
 end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);
 end.writeUInt32LE(directoryLength,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...locals,...centrals,end]);
}
export const archiveJson=(value:unknown):Uint8Array=>enc.encode(JSON.stringify(value,null,2)+'\n');
