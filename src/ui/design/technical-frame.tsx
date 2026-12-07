import type {ReactNode} from 'react';
import type {FrameVariant} from '../../domain/design/theme.ts';
import {OGTechCorners} from './og-tech-corners.tsx';
/** The original four independently animated 2px blue corner strokes are a
 * shared safe decorative component; public data remains ordinary semantic HTML.
 */
export function TechnicalFrame({children,variant='precision-01',intensity='standard',as='div',className=''}:{
  children:ReactNode;variant?:FrameVariant;intensity?:'off'|'subtle'|'standard';as?:'div'|'article'|'section';className?:string}){
  const content=<><span className="gi-original-corner-layer" aria-hidden="true"><OGTechCorners width={variant==='precision-02'?25:10}
    height={variant==='precision-02'?25:10} padding={2} intensity={intensity}/></span>{children}</>;
  const cls=`gi-technical-frame gi-frame-${variant} gi-frame-${intensity} ${className}`.trim();
  return as==='article'?<article className={cls}>{content}</article>:
    as==='section'?<section className={cls}>{content}</section>:<div className={cls}>{content}</div>;
}
