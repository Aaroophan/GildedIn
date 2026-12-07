/** Source-level provenance checks for the OG visual identity restoration.
 * Browser screenshot/perf/device acceptance remains manual and must never be inferred here.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PALETTES,minimumThemeContrast,defaultTheme} from '../../src/domain/design/theme.ts';
const source=(path:string)=>readFileSync(new URL(`../../${path}`,import.meta.url),'utf8');
test('OG-01 original blue/navy tokens are used and preserve accessible text contrast',()=>{
  assert.equal(PALETTES.dark.canvas,'#000E23');
  assert.equal(PALETTES.light.canvas,'#E7F1FF');
  assert.equal(defaultTheme().scene.preset,'wireframe');
  for(const palette of [PALETTES.dark,PALETTES.light]){
    for(const pair of minimumThemeContrast(palette))
      assert.ok(pair.ratio>=pair.minimum,`${pair.foreground} contrast ${pair.ratio} must exceed ${pair.minimum}`);
  }
});
test('OG-02 four original independent corner brackets animate without script injection',()=>{
  const css=source('src/app/og-visual-identity.css');
  const jsx=source('src/ui/design/og-tech-corners.tsx');
  for(let n=1;n<=4;n++)assert.ok(css.includes(`.gi-corners.gi-corners-og i:nth-child(${n})`));
  assert.match(jsx,/Array\.from\(\{length:4\}/);
  assert.match(jsx,/prefers-reduced-motion: reduce/);
  assert.match(jsx,/IntersectionObserver/);
  assert.match(jsx,/pointer-events:none|aria-hidden="true"/);
  assert.doesNotMatch(jsx,/eval\(|fetch\(|innerHTML|dangerouslySetInnerHTML/);
});
test('OG-03 original holographic scene is real deferred Three.js with cleanup and inert fallback',()=>{
  const three=source('src/ui/design/scene/three-scene.tsx');
  const host=source('src/ui/design/scene-backdrop.tsx');
  assert.match(three,/await import\('three'\)/);
  assert.match(three,/TorusGeometry/);
  assert.match(three,/IcosahedronGeometry/);
  assert.match(three,/new THREE\.WebGLRenderer/);
  assert.match(three,/cancelAnimationFrame/);
  assert.match(three,/webglcontextlost/);
  assert.match(three,/resources\.forEach\(resource=>resource\.dispose\(\)\)/);
  assert.match(host,/gi-scene-static/);
  assert.match(host,/reducedMotion/);
  assert.doesNotMatch(three,/fetch\(|ShaderMaterial|eval\(|innerHTML/);
});
test('OG-04 the OG dossier appears on the platform and signup remains a real navigation link',()=>{
  const page=source('src/app/(platform)/page.tsx');
  const dossier=source('src/ui/design/og-dossier-hero.tsx');
  const shell=source('src/ui/design/platform-shell.tsx');
  assert.match(page,/<OGDossierHero/);
  assert.match(page,/href="\/dashboard\/onboarding"/);
  assert.match(page,/publishedExamples\(\)/);
  assert.match(dossier,/CASE_FILE_#/);
  assert.match(dossier,/TechnicalFrame/);
  assert.match(shell,/<SceneBackdrop/);
  assert.match(shell,/<OGCursorTechCorners/);
  assert.match(shell,/ThemeScope/);
});
test('OG-05 login retains all server-side OAuth origin checks under OG presentation',()=>{
  const login=source('src/app/(account)/login/page.tsx');
  assert.match(login,/h\.get\('origin'\)!==env\.APP_CANONICAL_ORIGIN/);
  assert.match(login,/providerSignIn\('google',safe\)/);
  assert.match(login,/providerSignIn\('github',safe\)/);
  assert.match(login,/safeDashboardReturnTo/);
  assert.match(login,/gi-og-login-card/);
});
test('OG-06 private editor and public portfolio keep original data and policy boundaries',()=>{
  const owner=source('src/ui/owner/shell.tsx');
  const publicPage=source('src/server/tenancy/page.tsx');
  assert.match(owner,/<OGGridBackdrop/);
  assert.match(owner,/<OGTechCorners/);
  assert.match(owner,/ctx\.portfolio/);
  assert.match(publicPage,/resolveServerPublicPage/);
  assert.match(publicPage,/loadContent\(result\)/);
  assert.match(publicPage,/<OGGridBackdrop/);
  assert.match(publicPage,/OGTechCorners/);
  assert.match(publicPage,/<SemanticComposition/);
  assert.match(publicPage,/result\.release\.payload/);
  assert.doesNotMatch(publicPage,/getOwnedDraft\(|listOwnedDrafts\(/);
});
test('OG-07 original CSS never loads unverified third-party assets or defeats motion preferences',()=>{
  const css=source('src/app/og-visual-identity.css');
  assert.match(css,/#000e23/i);
  assert.match(css,/#0f73ff/i);
  assert.match(css,/--gi-font-display:'Oswald'/);
  assert.match(css,/gi-og-dossier/);
  assert.match(css,/gi-og-header/);
  assert.match(css,/prefers-reduced-motion:reduce/);
  assert.match(css,/forced-colors:active/);
  assert.doesNotMatch(css,/@import\b|url\(https?:/i);
});
