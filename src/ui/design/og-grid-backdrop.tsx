/** Original GildedIn's two-axis grid and quiet forensic instrumentation.
 * All displayed values are supplied by the caller from platform constants or an
 * already authorized public release; no private database fields are accessed.
 */
export function OGGridBackdrop({section='PORTFOLIO',subject='GILDEDIN'}:{section?:string;subject?:string}){
  const heading=section.slice(0,38).replace(/[^A-Za-z0-9 _-]/g,'').toUpperCase();
  const label=subject.slice(0,42).replace(/[^A-Za-z0-9 _-]/g,'').toUpperCase().replace(/\s+/g,'_');
  return <div aria-hidden="true" className="gi-og-grid-layer">
    <div className="gi-og-grid-graphics"/>
    <div className="gi-og-grid-vignette"/>
    <div className="gi-og-grid-data"><div>GILDEDIN // VISUAL SYSTEM</div>
      <div>TARGET_ID: {label||'PORTFOLIO'}</div>
      <div>SECTION_TITLE: {heading||'PORTFOLIO'}</div>
      <div>RENDER_MODE: DECLARATIVE</div></div>
    <div className="gi-og-grid-side-note">ORIGINAL // GILDEDIN</div>
  </div>;
}
export function ogCaseId(input:string):string{
  return Array.from(input.slice(0,16)).map(c=>c.charCodeAt(0).toString(16).toUpperCase().padStart(2,'0')).join('').slice(0,24)||'4749';
}
