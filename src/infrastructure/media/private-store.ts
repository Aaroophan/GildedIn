/** Private-only adapters. No public bucket keys or signed public object URLs. */
import {randomUUID} from 'node:crypto';
import {mkdir,open,readFile,rename,unlink,lstat} from 'node:fs/promises';
import {join,resolve,dirname,isAbsolute} from 'node:path';
import type {PrivateObjectStore} from '../../domain/media/contracts.ts';
import {MediaDenied,safePrivateMediaKey} from '../../domain/media/contracts.ts';
export class MemoryPrivateObjectStore implements PrivateObjectStore {
  readonly objects=new Map<string,Uint8Array>();
  failRead=false;failWrite=false;failDelete=false;
  async put(key:string,bytes:Uint8Array):Promise<void>{safePrivateMediaKey(key);if(this.failWrite)throw new MediaDenied('MEDIA_UNAVAILABLE');
    this.objects.set(key,new Uint8Array(bytes));}
  async get(key:string,maxBytes:number):Promise<Uint8Array|null>{safePrivateMediaKey(key);
    if(this.failRead)throw new MediaDenied('MEDIA_UNAVAILABLE');const b=this.objects.get(key);
    if(b&&b.byteLength>maxBytes)throw new MediaDenied('MEDIA_UNSAFE');return b?new Uint8Array(b):null;}
  async delete(key:string):Promise<void>{safePrivateMediaKey(key);
    if(this.failDelete)throw new MediaDenied('MEDIA_UNAVAILABLE');this.objects.delete(key);}
}
/** Development-only root; never select this on shared serverless or production storage. */
export class LocalPrivateObjectStore implements PrivateObjectStore {
  private readonly root:string;
  constructor(root:string){if(!root||!isAbsolute(resolve(root)))throw new MediaDenied('MEDIA_UNAVAILABLE');
    this.root=resolve(root);}
  private path(key:string):string {return join(this.root,safePrivateMediaKey(key));}
  async put(key:string,bytes:Uint8Array):Promise<void>{
    if(bytes.byteLength>3*1024*1024)throw new MediaDenied('MEDIA_FILE_LIMIT');
    const path=this.path(key);await mkdir(dirname(path),{recursive:true,mode:0o700});
    const tmp=path+'.'+randomUUID()+'.tmp';const handle=await open(tmp,'wx',0o600);
    try{await handle.writeFile(bytes);}finally{await handle.close();}
    try{await rename(tmp,path);}catch(e){await unlink(tmp).catch(()=>{});throw e;}
  }
  async get(key:string,maxBytes:number):Promise<Uint8Array|null>{const path=this.path(key);
    try{const st=await lstat(path);if(!st.isFile()||st.size>maxBytes)throw new MediaDenied('MEDIA_UNSAFE');
      return new Uint8Array(await readFile(path));}
    catch(e){if(e&&typeof e==='object'&&'code' in e&&e.code==='ENOENT')return null;throw e;}}
  async delete(key:string):Promise<void>{try{await unlink(this.path(key));}
    catch(e){if(!(e&&typeof e==='object'&&'code' in e&&e.code==='ENOENT'))throw e;}}
}
