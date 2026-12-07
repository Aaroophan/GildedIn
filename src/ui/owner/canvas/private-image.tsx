'use client';
import {useState} from 'react';
import type {CanvasView} from './contracts.ts';
import {ownerCanvasImagePath} from './media-preview-model.ts';
/** The URL is constructed from validated IDs; browser errors never imply that an upload is missing. */
export default function PrivateImage({view,mediaId,alt,caption}:{view:Pick<CanvasView,'portfolioId'|'doc'|'media'>;mediaId:unknown;alt:string;caption?:string}){
  const src=ownerCanvasImagePath(view.portfolioId,mediaId,view.doc.mediaRefs);
  const [failed,setFailed]=useState<string|null>(null);
  const info=view.media.find(m=>m.mediaId===mediaId);
  const denied=info&&(info.kind!=='image'||info.privacyErased||!['ready_private','ready_public'].includes(info.state));
  return <figure className="gi-owner-image-preview">
    {src&&!denied&&failed!==src?<img src={src} alt={alt} loading="lazy" decoding="async" onError={()=>setFailed(src)}/>:
      <div className="gi-canvas-placeholder" role="status">{!src?'No attached image selected.':denied?
        'This image is not ready for private viewing.':'The image could not be loaded from private storage.'}
        {' '}<a href="/dashboard/tools/media">Check media library</a>{src&&!denied&&failed===src?<button type="button" onClick={()=>setFailed(null)}>Retry image</button>:null}</div>}
    {caption?<figcaption>{caption}</figcaption>:null}
    {info?.state==='ready_private'&&!denied?<small>Private image · publication approval not granted</small>:null}
  </figure>;
}
