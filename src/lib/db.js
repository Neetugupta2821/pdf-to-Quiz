// Tiny IndexedDB wrapper for the question bank (images make it too big for localStorage).
const DB_NAME = 'pdf-quiz', STORE = 'questions';

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx(mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const result = fn(t.objectStore(STORE));
    t.oncomplete = () => { db.close(); resolve(result?.result ?? result); };
    t.onerror = () => { db.close(); reject(t.error); };
  });
}

export const getAllQuestions = () => tx('readonly', (s) => s.getAll());
export const putQuestions = (list) => tx('readwrite', (s) => list.forEach((q) => s.put(q)));
export const deleteQuestion = (id) => tx('readwrite', (s) => s.delete(id));
export const clearQuestions = () => tx('readwrite', (s) => s.clear());

// The quiz uses the bank saved in this browser; if that is empty it falls back to
// public/questions.json, which is how you publish a bank for everyone (see README).
export async function loadBank() {
  const local = await getAllQuestions();
  if (local.length) return { questions: local, source: 'browser' };
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}questions.json`, { cache: 'no-cache' });
    if (res.ok) {
      const data = await res.json();
      const list = Array.isArray(data) ? data : data.questions;
      if (list?.length) return { questions: list, source: 'file' };
    }
  } catch { /* no published file */ }
  return { questions: [], source: 'none' };
}

export const normalize = (t) =>
  t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
