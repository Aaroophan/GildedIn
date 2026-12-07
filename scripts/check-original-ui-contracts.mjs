/** Static OG restoration gate. Does not claim browser, GPU or pixel-identical output. */
import {readFileSync} from 'node:fs';
const text=path=>readFileSync(new URL(`../${path}`,import.meta.url),'utf8');
const css=text('src/app/og-visual-identity.css');
const page=text('src/app/(platform)/page.tsx');
const scene=text('src/ui/design/scene/three-scene.tsx');
const corners=text('src/ui/design/og-tech-corners.tsx');
const shell=text('src/ui/design/platform-shell.tsx');
const publicPage=text('src/server/tenancy/page.tsx');
const login=text('src/app/(account)/login/page.tsx');
const owner=text('src/ui/owner/shell.tsx');
const errors=[];
const requirePart=(present,reason)=>{if(!present)errors.push(reason);};
requirePart(css.includes('#000e23')&&css.includes('#0f73ff'),'OG dark navy and electric blue tokens missing');
requirePart(css.includes('prefers-reduced-motion:reduce')&&css.includes('forced-colors:active'),'motion and contrast fallbacks missing');
requirePart(!/@import\b|url\(https?:/i.test(css),'external CSS/font assets were not reviewed');
requirePart(page.includes('<OGDossierHero'),'original case-file hero not mounted');
requirePart(corners.includes('length:4')&&corners.includes('IntersectionObserver'),'animated OG corners not present');
requirePart(scene.includes('TorusGeometry')&&scene.includes('IcosahedronGeometry')&&scene.includes('WebGLRenderer'),'real OG Three.js scene absent');
requirePart(scene.includes('webglcontextlost')&&scene.includes('resources.forEach'),'Three.js GPU cleanup missing');
requirePart(shell.includes('SceneBackdrop')&&shell.includes('OGCursorTechCorners'),'platform cinematic scene absent');
requirePart(publicPage.includes('resolveServerPublicPage')&&publicPage.includes('SemanticComposition'),'public authorization or composition missing');
requirePart(login.includes('providerSignIn')&&login.includes('gi-og-login-card'),'OAuth sign-in broken by style update');
requirePart(owner.includes('ctx.portfolio')&&owner.includes('OGGridBackdrop'),'owner-scoped workspace broken');
if(errors.length){console.error('FAIL OG visual contracts: '+errors.join('; '));process.exit(1);}
console.log('PASS: original GildedIn visual-source contracts, safe fallback and existing server boundaries. Live browser QA still needed.');
