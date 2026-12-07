import type {Metadata} from 'next';
import {PlatformShell} from '@/ui/design/platform-shell.tsx';
import {OGDossierHero} from '@/ui/design/og-dossier-hero.tsx';
import {TechnicalFrame} from '@/ui/design/technical-frame.tsx';
import {requireTenancyRepository} from '@/bootstrap/identity-runtime.ts';
import {loadServerEnvironment} from '@/server/config/server.ts';
import type {PublicDirectoryItem} from '@/domain/tenancy/ports.ts';
export const dynamic='force-dynamic';
export const metadata:Metadata={title:'GildedIn | Your Instant Portfolio',
  description:'Create an original professional portfolio with a visual editor, secure private drafts and explicit publishing.',
  robots:{index:false,follow:false}};
/** No mock "featured" users. Only current-policy-verified public releases qualify. */
async function publishedExamples():Promise<PublicDirectoryItem[]>{
  try{const env=loadServerEnvironment();return (await (await requireTenancyRepository())
    .searchDirectory(env.APP_CANONICAL_ORIGIN,{query:'',tag:'',cursor:null,limit:3})).items;
  }catch{return [];} // Optional directory unavailable: no synthetic public profiles.
}
const features=[
  {index:'01',title:'Your story, your space.',description:'Start with a name, what you do, and a short introduction. No mandatory professional history.'},
  {index:'02',title:'Compose without limits to your imagination.',description:'Position, arrange and style safe responsive blocks. Keep content separate from presentation.'},
  {index:'03',title:'Publish on your terms.',description:'Save privately, preview the exact draft and explicitly activate an immutable release.'}
] as const;
export default async function HomePage(){
  const examples=await publishedExamples();
  return <PlatformShell allowCinematic={process.env.APP_EMERGENCY_DISABLE_CINEMATIC!=='true'}>
    <main id="main" className="gi-main gi-og-main">
      <OGDossierHero title="GildedIn" eyebrow="YOUR INSTANT PORTFOLIO" tagline="Your space on the web. Your work, your way."
        introduction="Build a professional portfolio without writing code. A visual canvas, reusable content and a site that feels like you."
        actions={<><a href="/dashboard/onboarding" className="gi-og-action-primary">Create your portfolio <span aria-hidden="true">&#8599;</span></a>
          <a href="#gi-foundations" className="gi-og-action-secondary">Explore the experience <span aria-hidden="true">&#8595;</span></a></>}/>
      <section id="gi-vision" className="gi-og-section gi-og-about-section" aria-labelledby="gi-vision-heading">
        <TechnicalFrame className="gi-og-section-panel" as="section" variant="precision-02">
          <p className="gi-og-index">01 // THE VISION</p>
          <h2 id="gi-vision-heading" className="gi-og-section-title">A professional portfolio. <em>Distinctly yours.</em></h2>
          <div className="gi-og-divider" aria-hidden="true"/>
          <div className="gi-og-about-copy"><p>GildedIn brings the original dossier-inspired visual identity to every portfolio: deep navy, blue technical grids, moving corner brackets and cinematic depth.</p>
            <p>You can begin with a private draft, choose what you want to share and publish only when your work is ready.</p></div>
        </TechnicalFrame>
      </section>
      <section id="gi-foundations" className="gi-og-section" aria-labelledby="gi-foundations-heading">
        <p className="gi-og-index">02 // THE EXPERIENCE</p>
        <h2 className="gi-og-section-title" id="gi-foundations-heading">Make it <em>yours.</em></h2>
        <div className="gi-og-features">
          {features.map((item)=><TechnicalFrame key={item.index} as="article" className="gi-og-feature-card" intensity="standard">
            <span className="gi-og-feature-number">{item.index} / ACCESS FILE</span>
            <h3>{item.title}</h3><p>{item.description}</p>
            <span className="gi-og-card-foot" aria-hidden="true">GILDEDIN / PORTFOLIO</span>
          </TechnicalFrame>)}
        </div>
        <p className="gi-og-stage-disclaimer">Publishing, media uploads and advanced features depend on separate security and reliability checks. An eligible provider account must be verified before production use.</p>
      </section>
      <section id="gi-portfolios" className="gi-og-section gi-og-portfolio-examples" aria-labelledby="gi-portfolios-heading">
        <p className="gi-og-index">03 // LIVE PORTFOLIOS</p>
        <h2 id="gi-portfolios-heading" className="gi-og-section-title">Published <em>work.</em></h2>
        {examples.length?<div className="gi-og-features">{examples.map(entry=><TechnicalFrame key={entry.portfolioId}
          as="article" className="gi-og-feature-card"><span className="gi-og-feature-number">VERIFIED PUBLIC RELEASE</span>
          <h3>{entry.title}</h3><a href={entry.canonicalUrl}>Explore portfolio <span aria-hidden="true">&#8599;</span></a>
        </TechnicalFrame>)}</div>:
          <TechnicalFrame className="gi-og-empty-portfolio" as="section"><p>No published portfolios are available to feature yet.</p>
            <p>Unlisted, unpublished and owner-disabled portfolios stay out of discovery.</p>
            <a href="/dashboard/onboarding" className="gi-og-action-secondary">Start with your private draft</a></TechnicalFrame>}
      </section>
      <div className="gi-og-final-cta"><p className="gi-og-index">READY TO BEGIN?</p>
        <h2>It starts with <em>you.</em></h2><a className="gi-og-action-primary" href="/dashboard/onboarding">Create your portfolio</a></div>
    </main>
  </PlatformShell>;
}
