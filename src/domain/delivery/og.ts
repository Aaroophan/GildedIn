/** Deterministic publisher-owned social artwork: fixed SVG vocabulary, no external resources. */
const escapeXml=(s:string)=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
  .replace(/"/g,'&quot;').replace(/'/g,'&apos;');
export function composeOgSvg(displayName:string,role:string):string{
  const title=escapeXml(displayName.slice(0,90));
  const subtitle=escapeXml(role.slice(0,110));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" role="img" aria-label="Portfolio preview">
<rect width="1200" height="630" fill="#06152B"/>
<path d="M40 92V40H92 M1108 40H1160V92 M40 538V590H92 M1108 590H1160V538" stroke="#56BCF8" stroke-width="4" fill="none"/>
<path d="M40 310H1160 M600 40V590" stroke="#174369" stroke-width="2" opacity=".5"/>
<text x="98" y="160" fill="#80D3FA" font-family="Arial,sans-serif" font-size="26" letter-spacing="6">GILDEDIN / PORTFOLIO</text>
<text x="98" y="314" fill="#F2F8FF" font-family="Arial,sans-serif" font-size="64" font-weight="bold">${title}</text>
<text x="98" y="380" fill="#91AFD2" font-family="Arial,sans-serif" font-size="34">${subtitle}</text>
<path d="M98 452H580" stroke="#56BCF8" stroke-width="4"/>
<text x="98" y="535" fill="#80D3FA" font-family="Arial,sans-serif" font-size="22">PUBLIC PORTFOLIO</text></svg>`;
}
