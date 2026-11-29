'use client';
/** Always show a usable outbound link. Privacy-conscious iframe is a visitor-triggered island. */
import {useState} from 'react';
export function ConsentVideoEmbed({preview}:{preview:{kind:'youtube';embedUrl:string;fallbackUrl:string;title:string}}){
  const [consent,setConsent]=useState(false);
  // Server parser owns these exact URL forms; repeat a narrow guard at the client boundary.
  const safe=/^https:\/\/www\.youtube-nocookie\.com\/embed\/[A-Za-z0-9_-]{11}$/.test(preview.embedUrl)&&
    /^https:\/\/www\.youtube\.com\/watch\?v=[A-Za-z0-9_-]{11}$/.test(preview.fallbackUrl);
  if(!safe)return null;
  return <section aria-label={preview.title} className="gi-public-video-preview">
    <h2>{preview.title}</h2>
    <p>This video is hosted on YouTube. The player connects to YouTube only if you choose to load it.</p>
    {consent?<iframe title={preview.title} src={preview.embedUrl} loading="lazy"
      referrerPolicy="no-referrer" sandbox="allow-scripts allow-same-origin allow-presentation"
      allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen/>:
      <button type="button" onClick={()=>setConsent(true)}>Load YouTube video</button>}
    <p><a href={preview.fallbackUrl} target="_blank" rel="noopener noreferrer external">Watch on YouTube</a></p>
  </section>;
}
