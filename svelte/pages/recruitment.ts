export type EditionPhase = 'draft' | 'published' | 'selection' | 'closed';
export type DayKind = 'off' | 'required' | 'extra';
export type DaySlot = { day: number; kind: DayKind; start: string; end: string };
export type Turma = { id: number; name: string };
export type EditionOption = { id: number; title: string; phase: EditionPhase };
export type EditionFields = {
  title: string; turmaId: number | ''; venue: string;
  opensAt: string; closesAt: string; auditionAt: string; resultsAt: string;
  minAge: number | null | undefined; maxAge: number | null | undefined;
  vacancies: number | null | undefined; minExtra: number | undefined;
  schedule: DaySlot[];
};
export type EditionDraft = EditionFields & { id?: number };
export type Edition = EditionFields & EditionOption & { registrationCount: number | null; attendanceCount: number | null };
export type Sex = 'female' | 'male' | 'unspecified';
export type Application = {
  id: number; name: string; protocol: string; age: number; birthDate: string; sex: Sex; phone: string;
  days: number[]; arrivalAt: string | null; role: 'female' | 'male' | null; revision: number;
  nameAuthorized: boolean; publicationMinor: boolean;
};
export type EditionPanel = { edition: Edition; applications: Application[]; now: string };

export const editionPhaseLabels: Record<EditionPhase, string> = {
  draft: 'Rascunho', published: 'Publicada', selection: 'Em seleção', closed: 'Finalizada',
};

const rioBranco = 'America/Rio_Branco';
const displayDate = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: rioBranco });
const schoolClock = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeStyle: 'short', timeZone: rioBranco });

export function formatSelectionDate(value: string) {
  return displayDate.format(new Date(value + ':00-05:00'));
}

export function schoolMinute(timestamp: number) {
  return schoolClock.format(timestamp).replace(' ', 'T');
}

