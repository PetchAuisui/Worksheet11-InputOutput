// Worksheet settings the teacher controls: open (students can work and submit) or closed.
import { getJson, putJson } from './store.js';

export const SETTINGS = 'ws11/settings.json';
// Pages hear about a close within ~30 s, so work finished just after the close still counts.
export const GRACE_MS = 30e3;

/** { open, at } — the worksheet is open until a teacher closes it. at: when it was last opened or closed. */
export async function getSettings() {
  const s = await getJson(SETTINGS, { fresh: true });
  return { open: !s || s.open !== false, at: (s && s.at) || null };
}

export async function setOpen(open, by) {
  const s = { v: 1, open: open === true, at: new Date().toISOString(), by: by || '' };
  await putJson(SETTINGS, s, { overwrite: true });
  return { open: s.open, at: s.at };
}

/** Was the worksheet closed when this sheet was finished? Sheets finished before the close may arrive later (no internet). */
export function closedAt(settings, doneAt) {
  if (settings.open) return false;
  const t = Date.parse(settings.at || '');
  return !Number.isFinite(t) || doneAt > t + GRACE_MS;
}
