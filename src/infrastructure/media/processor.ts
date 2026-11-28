/** Image codec belongs behind an injectable port, and is never loaded in public delivery. */
import {createRequire} from 'node:module';
import type {MediaProcessor,MediaKind,VerifiedMedia,ProposedMime} from '../../domain/media/contracts.ts';
import {MediaDenied,conservativePdfScreen} from '../../domain/media/contracts.ts';
import {PRODUCT_LIMITS} from '../../shared/domain/limits.ts';

/** A vetted server-side Sharp installation is a prerequisite; missing codec fails closed.
 * Release dependency installation/locked supply chain remains a separate deploy gate.
 */
export class RestrictiveMediaProcessor implements MediaProcessor {
  async normalize(kind:MediaKind,mime: string,bytes:Uint8Array):Promise<VerifiedMedia>{
    if(kind==='resume_pdf'){
      if(mime!=='application/pdf')throw new MediaDenied('MEDIA_UNSAFE');
      conservativePdfScreen(bytes);
      // Pure structural screening is not a malware scanner. PDF cannot be auto-approved publicly.
      return {verifiedMimeType:'application/pdf',originalBytes:bytes.byteLength,
        pdf:{parseOk:false,aiExtractionAllowed:false},
        variants:[{kind:'pdf',bytes:new Uint8Array(bytes),mimeType:'application/pdf'}]};
    }
    if(bytes.byteLength<12||bytes.byteLength>PRODUCT_LIMITS.imageBytes)throw new MediaDenied('MEDIA_FILE_LIMIT');
    const signature=Buffer.from(bytes.subarray(0,12));
    const detected=signature.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?'image/png':
      signature.subarray(0,3).equals(Buffer.from([255,216,255]))?'image/jpeg':
      signature.subarray(0,4).toString('ascii')==='RIFF'&&signature.subarray(8,12).toString('ascii')==='WEBP'?'image/webp':null;
    if(!detected||detected!==mime)throw new MediaDenied('MEDIA_UNSAFE');
    let sharp:((source:Uint8Array,options:Record<string,unknown>)=>any);
    try{sharp=createRequire(import.meta.url)('sharp') as typeof sharp;}
    catch{throw new MediaDenied('MEDIA_UNAVAILABLE');}
    try{
      const input=sharp(bytes,{limitInputPixels:PRODUCT_LIMITS.maxImageWidth*PRODUCT_LIMITS.maxImageHeight,
        failOn:'error',animated:false,sequentialRead:true});
      const meta=await input.metadata();
      if(!meta.width||!meta.height||meta.width>4096||meta.height>4096||
        (meta.pages??1)!==1||!['png','jpeg','webp'].includes(meta.format??'')||
        `image/${meta.format}`!==detected&&!(meta.format==='jpeg'&&detected==='image/jpeg'))
        throw new MediaDenied('MEDIA_UNSAFE');
      const work=sharp(bytes,{limitInputPixels:4096*4096,failOn:'error',animated:false});
      // Rotate according to EXIF, then strip ALL metadata and convert to non-executable WebP.
      const display=new Uint8Array(await work.rotate().resize({width:1280,height:1280,fit:'inside',withoutEnlargement:true})
        .webp({quality:80,effort:4}).toBuffer());
      const thumb=new Uint8Array(await sharp(bytes,{limitInputPixels:4096*4096,failOn:'error',animated:false})
        .rotate().resize({width:320,height:320,fit:'inside',withoutEnlargement:true})
        .webp({quality:72,effort:4}).toBuffer());
      if(display.length<16||thumb.length<16||display.length>2*1024*1024||thumb.length>1024*1024)
        throw new MediaDenied('MEDIA_UNSAFE');
      return {verifiedMimeType:detected as ProposedMime,originalBytes:bytes.byteLength,
        image:{width:meta.width,height:meta.height,orientationApplied:Boolean(meta.orientation&&meta.orientation!==1)},
        variants:[{kind:'display',mimeType:'image/webp',bytes:display},
          {kind:'thumb',mimeType:'image/webp',bytes:thumb}]};
    }catch(e){if(e instanceof MediaDenied)throw e;throw new MediaDenied('MEDIA_UNSAFE');}
  }
}
