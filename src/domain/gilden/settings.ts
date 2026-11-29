/** Stable settings DTO avoids persistence/domain import cycles. */
export type GildenTone='professional'|'friendly'|'concise';
export type GildenPlacement='bottom-right'|'bottom-left';
export type GildenTheme='navy'|'light';
export interface GildenSettings {name:string;greeting:string;tone:GildenTone;placement:GildenPlacement;
  theme:GildenTheme;suggestedQuestions:string[];}
