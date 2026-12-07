/** Original GildedIn Hero's central case-file card, glass + scanning underline
 * + signature technical corners, now driven by page data rather than the old
 * personal portfolio database/API. SSR headings and links work without JS. */
import type {ReactNode} from 'react';
import {IntroHeading} from './intro.tsx';
import {TechnicalFrame} from './technical-frame.tsx';
import {ogCaseId} from './og-grid-backdrop.tsx';
import {OGDossierTilt} from './og-dossier-tilt.tsx';
export function OGDossierHero({title,tagline,introduction,eyebrow='WELCOME TO THE ARCHIVE',
  actions,variant='platform'}:{title:string;tagline:string;introduction?:string;eyebrow?:string;
  actions?:ReactNode;variant?:'platform'|'portfolio'}){
  return <section className={`gi-og-hero gi-og-hero-${variant}`} aria-label={`${title} introduction`}>
    <div className="gi-og-orbit-lines" aria-hidden="true"><i/><i/><i/></div>
    <div className="gi-og-hero-stage">
      <OGDossierTilt><TechnicalFrame className="gi-og-dossier" variant="precision-02" intensity="standard" as="article">
        <p className="gi-og-case-label">CASE_FILE_#: {ogCaseId(title)}</p>
        <div className="gi-og-greeting"><span className="gi-og-handwriting">{eyebrow}</span>
          <span aria-hidden="true" className="gi-og-greeting-dot"/></div>
        <div className="gi-og-dossier-title"><IntroHeading title={title}/></div>
        <div className="gi-og-scanner" aria-hidden="true"/>
        {tagline?<p className="gi-og-dossier-tagline">{tagline}</p>:null}
        {introduction?<p className="gi-og-dossier-introduction">{introduction}</p>:null}
      </TechnicalFrame></OGDossierTilt>
      {actions?<nav className="gi-og-hero-actions" aria-label="Getting started">{actions}</nav>:null}
      <p className="gi-og-scroll-prompt"><span aria-hidden="true">|</span> SCROLL TO EXPLORE</p>
    </div>
  </section>;
}
