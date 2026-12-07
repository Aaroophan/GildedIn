'use client';
/** OG-styled platform header; functionality and owner/public data boundaries unchanged. */
import {useEffect,useState} from 'react';
import type {ReactNode} from 'react';
import {defaultTheme} from '../../domain/design/theme.ts';
import type {Appearance} from '../../domain/design/theme.ts';
import {ThemeScope} from './theme-scope.tsx';
import {MotionProvider,MotionControls} from './motion-settings.tsx';
import {SceneBackdrop} from './scene-backdrop.tsx';
import {OGGridBackdrop} from './og-grid-backdrop.tsx';
import {OGCursorTechCorners} from './og-cursor-corners.tsx';
const KEY='gildedin:platform-appearance:v1';
const NAV=[['/#gi-vision','Vision'],['/#gi-foundations','The experience'],
  ['/#gi-portfolios','Portfolios'],['/directory','Directory'],['/privacy','Privacy'],['/login','Sign in']] as const;
export function PlatformShell({children,allowCinematic=true}:{children:ReactNode;allowCinematic?:boolean}){
  const [appearance,setAppearance]=useState<Appearance>('dark');
  const [scrolled,setScrolled]=useState(false);
  useEffect(()=>{
    try{const saved=localStorage.getItem(KEY);if(saved==='dark'||saved==='light')setAppearance(saved);}catch{}
    const scroll=()=>setScrolled(window.scrollY>50);scroll();
    window.addEventListener('scroll',scroll,{passive:true});
    return()=>window.removeEventListener('scroll',scroll);
  },[]);
  const change=()=>{const next=appearance==='dark'?'light':'dark';setAppearance(next);
    try{localStorage.setItem(KEY,next);}catch{}};
  const theme=defaultTheme(appearance);
  return <ThemeScope theme={theme} className="gi-landing gi-og-platform">
    <MotionProvider defaultMotion={theme.defaultMotion}>
      <OGGridBackdrop section="PLATFORM" subject="GILDEDIN"/>
      {allowCinematic?<SceneBackdrop theme={theme}/>:null}
      <OGCursorTechCorners/>
      <header className={`gi-brand-header gi-og-header${scrolled?' gi-og-header-scrolled':''}`}>
        <a href="/" className="gi-brand gi-og-brand" aria-label="GildedIn home">{'GildedIn'.split('').map((c,i)=><span key={i}>{c}</span>)}</a>
        <nav className="gi-og-desktop-nav" aria-label="Platform navigation">
          {NAV.map(([href,label])=><a href={href} key={href}>{label}</a>)}
          <button className="gi-og-theme-toggle" type="button" onClick={change} aria-label={`Switch to ${appearance==='dark'?'light':'dark'} appearance`}>
            <span aria-hidden="true">{appearance==='dark'?'\u263e':'\u2600'}</span><span>{appearance==='dark'?'Light':'Dark'}</span></button>
        </nav>
        <details className="gi-og-mobile-menu"><summary>Menu <span aria-hidden="true">+</span></summary>
          <nav aria-label="Mobile platform navigation">{NAV.map(([href,label])=><a href={href} key={href}>{label}</a>)}
            <button type="button" onClick={change}>{appearance==='dark'?'Light':'Dark'} theme</button></nav>
        </details>
      </header>
      {children}
      <footer className="gi-og-footer"><span>GILDEDIN // PORTFOLIO SYSTEM</span>
        <nav aria-label="Footer navigation"><a href="/directory">Directory</a><a href="/privacy">Privacy</a>
          <a href="/login">Account</a></nav><span>ORIGINAL VISUAL LANGUAGE</span></footer>
      <details className="gi-og-effects-panel"><summary>Visual intensity</summary>
        <div className="gi-preference-panel"><MotionControls/></div></details>
    </MotionProvider>
  </ThemeScope>;
}
