'use client';
/** A narrow, optional client island. Published images are also ordinary links without JS.
 * Browser-native dialog supplies Esc, focus trapping, and accessible close semantics. */
import {useRef,useState} from 'react';
export interface GalleryImage {key:string;url:string;alt:string;caption:string;decorative:boolean;
  width?:number;height?:number;}
export function GalleryLightbox({images}:{images:readonly GalleryImage[]}){
  const dialog=useRef<HTMLDialogElement>(null),returnFocus=useRef<HTMLButtonElement|null>(null);
  const [active,setActive]=useState(0);
  const open=(index:number,trigger:HTMLButtonElement)=>{
    const d=dialog.current;if(!d||typeof d.showModal!=='function')return;
    returnFocus.current=trigger;setActive(index);
    try{d.showModal();}catch{ /* The normal image link remains available. */ }
  };
  const current=images[active];
  return <section className="gi-public-detail-section" aria-label="Project images">
    <h2>Gallery</h2>
    <div className="gi-public-gallery">{images.map((image,index)=><figure key={image.key}>
      <a href={image.url} target="_blank" rel="noopener noreferrer" aria-label={`Open ${image.alt||'project image'} in a new tab`}>
        <img src={image.url} width={image.width} height={image.height} alt={image.decorative?'':image.alt}
          loading="lazy" decoding="async"/>
      </a>
      {image.caption?<figcaption>{image.caption}</figcaption>:null}
      <button type="button" onClick={e=>open(index,e.currentTarget)}
        aria-label={`Preview ${image.alt||'project image'} in a dialog`}>Preview image</button>
    </figure>)}</div>
    <dialog ref={dialog} className="gi-public-gallery-dialog"
      aria-label="Project image preview" onClose={()=>returnFocus.current?.focus()}>
      <form method="dialog"><button type="submit" aria-label="Close image preview">Close</button></form>
      {current?<figure><img src={current.url} alt={current.decorative?'':current.alt}/>
        {current.caption?<figcaption>{current.caption}</figcaption>:null}</figure>:null}
    </dialog>
  </section>;
}
