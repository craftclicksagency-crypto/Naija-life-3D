import type { BodyTypeId } from '@naija-life/shared';

/** Common Nigerian first names for the name dice on the creation screen. Generic names, not real people. */
const NAMES: Record<BodyTypeId, readonly string[]> = {
  male: ['Chidi', 'Tunde', 'Emeka', 'Ibrahim', 'Segun', 'Musa', 'Obinna', 'Yusuf', 'Kunle', 'Nnamdi', 'Bayo', 'Sani', 'Ikenna', 'Femi', 'Danjuma'],
  female: ['Ngozi', 'Aisha', 'Funmi', 'Chioma', 'Zainab', 'Amaka', 'Bisi', 'Hauwa', 'Nkechi', 'Yetunde', 'Halima', 'Ifeoma', 'Kemi', 'Adaeze', 'Maryam'],
};

export function randomCitizenName(body: BodyTypeId, current = ''): string {
  const pool = NAMES[body].filter(n => n !== current);
  return pool[Math.floor(Math.random() * pool.length)];
}
