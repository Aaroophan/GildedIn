import {notFound,redirect} from 'next/navigation';
import {requireOwnerPage} from '@/server/owner/context.ts';
import {OWNER_TOOLS} from '@/ui/owner/shell.tsx';
import PublicationManager from '@/ui/owner/publication-manager.tsx';
import SeoSettings from '@/ui/owner/seo-settings.tsx';
import FeedSettings from '@/ui/owner/feed-settings.tsx';
import GildenSettings from '@/ui/owner/gilden-settings.tsx';
import OwnerInbox from '@/ui/owner/inbox.tsx';
import OwnerAnalytics from '@/ui/owner/analytics.tsx';
import OwnerExportDeletion from '@/ui/owner/export-deletion.tsx';
export const dynamic='force-dynamic';
const labels:Record<string,[string,string]>={
  sections:['Sections & collections','The visual section manager will arrive with the canvas editor. You can edit your initial Hero content now.'],
  media:['Media','Secure image and PDF ingestion, quota reservations and deletion will arrive with Issue 12. New uploads are unavailable.'],
  publishing:['Publications','Release preparation, publication, restoration and propagation tracking will arrive with Issue 13. Your draft cannot be published from this screen.'],
  gilden:['Gilden privacy','Gilden is disabled until explicit field approvals, release binding and AI-provider privacy gates are verified in Issue 16.'],
  inbox:['Contact inbox','Owner-only short-lived messages, with explicit visitor consent and 30-day retention.'],
  analytics:['Analytics','Aggregate-only recorded page and click counts, subject to operator privacy checks; visitor profiling is not enabled.'],
  seo:['SEO & discovery','Search-engine preferences are saved privately and become active only after explicit publication.'],
  feeds:['Writing & integrations','One RSS or Medium feed, owner-reviewed summaries, and public GitHub metadata.'],
  exports:['Exports & deletion','Account-level portable export and irreversible deletion with fresh authentication and explicit confirmation.']};
export default async function ToolPage({params}:{params:Promise<{tool:string}>}){
  const tool=(await params).tool;
  if(!OWNER_TOOLS.includes(tool))notFound();
  const {account,portfolio}=await requireOwnerPage();
  if(tool==='exports')return <main id="main" className="gi-owner-main"><p className="gi-eyebrow">PRIVATE / DATA RIGHTS</p>
    <h1>Exports &amp; account deletion</h1><OwnerExportDeletion/></main>;
  if(!portfolio)redirect('/dashboard/onboarding');
  if(tool==='publishing')return <main id="main" className="gi-owner-main"><p className="gi-eyebrow">OWNER-ONLY / PUBLICATION</p>
    <h1>Publications</h1><p>Validate, deliberately activate and restore immutable revisions. Draft changes never publish themselves.</p>
    <PublicationManager portfolioId={portfolio.portfolioId} accountId={account.accountId}
      initialDraftRevision={portfolio.draftRevision} initialActiveReleaseId={portfolio.activeReleaseId}
      canonicalUrl={portfolio.canonicalUrl}/></main>;
  if(tool==='gilden')return <main id="main" className="gi-owner-main">
    <p className="gi-eyebrow">OWNER-ONLY / GILDEN AI</p><h1>Gilden privacy &amp; knowledge</h1>
    <p>Review exactly what Gilden may know, grant separate field approvals and control live opt-in.
      A paused assistant does not affect your published portfolio.</p>
    <GildenSettings portfolioId={portfolio.portfolioId}/></main>;
  if(tool==='inbox')return <main id="main" className="gi-owner-main"><p className="gi-eyebrow">OWNER-ONLY / PRIVATE CONTACT</p>
    <h1>Contact inbox</h1><OwnerInbox portfolioId={portfolio.portfolioId}/></main>;
  if(tool==='analytics')return <main id="main" className="gi-owner-main"><p className="gi-eyebrow">OWNER-ONLY / PRIVACY-SAFE METRICS</p>
    <h1>Analytics</h1><OwnerAnalytics portfolioId={portfolio.portfolioId}/></main>;
  if(tool==='feeds')return <main id="main" className="gi-owner-main">
    <p className="gi-eyebrow">OWNER-ONLY / EXTERNAL WRITING</p><h1>Writing &amp; integrations</h1>
    <p>Review remote previews, maintain manual links and save a private article snapshot. Nothing changes publicly until Publish.</p>
    <FeedSettings portfolioId={portfolio.portfolioId}/></main>;
  if(tool==='seo')return <main id="main" className="gi-owner-main"><p className="gi-eyebrow">OWNER-ONLY / SEARCH</p>
    <h1>SEO &amp; discovery</h1><p>Control the next published release’s search metadata. This never changes the currently active public release.</p>
    <SeoSettings portfolioId={portfolio.portfolioId}/></main>;
  const [title,description]=labels[tool];
  return <main id="main" className="gi-owner-main"><p className="gi-eyebrow">OWNER WORKSPACE</p><h1>{title}</h1>
    <div className="gi-owner-panel"><p>{description}</p><p>No unsaved or unpublished data is exposed on this page.</p>
      <a href="/dashboard">Back to overview</a></div></main>;
}
