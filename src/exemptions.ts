// Gage exemption list (Task A8): vehicle categories exempt from the odd-even restriction under
// Pergub DKI 88/2019 (amending Pergub 155/2018), cross-checked against jakarta.go.id's own
// summary page. Rendered by src/exemptions-sheet.ts, reachable from the status chip and About.
import raw from '../data/curated/exemptions.json';

export interface ExemptionItem {
  id: string;
  id_label: string;
  en_label: string;
  note_id: string;
  note_en: string;
}

export interface ExemptionsData {
  source: string[];
  as_of: string;
  items: ExemptionItem[];
}

export const EXEMPTIONS: ExemptionsData = raw;
