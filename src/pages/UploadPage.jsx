import { useEffect, useRef, useState } from 'react';
import QuestionEditor, { problems } from '../components/QuestionEditor.jsx';
import { getAllQuestions, putQuestions, deleteQuestion, clearQuestions, normalize } from '../lib/db.js';

const newId = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()));

export default function UploadPage() {
  const [bank, setBank] = useState([]);
  const [drafts, setDrafts] = useState([]);
  const [progress, setProgress] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const abortRef = useRef(null);
  const fileName = useRef('');

  const refresh = async () => setBank(await getAllQuestions());
  useEffect(() => { refresh(); }, []);

  async function handlePdf(file) {
    if (!file || busy) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setMessage('Please choose a PDF file.');
      return;
    }
    setBusy(true); setDrafts([]); setMessage(''); fileName.current = file.name;
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const { extractQuestions } = await import('../lib/extract.js'); // loaded only on this page
      const found = await extractQuestions(file, setProgress, { signal: controller.signal });
      setDrafts(markDuplicates(found, bank));
      setMessage(`Found ${found.length} question(s). Check them below, then save.`);
    } catch (err) {
      console.error(err);
      setMessage(`Could not read this PDF: ${err.message}`);
    } finally {
      setBusy(false); setProgress(null);
    }
  }

  function markDuplicates(found, existing) {
    const ids = new Set(existing.map((q) => q.sourceId).filter(Boolean));
    const texts = new Set(existing.map((q) => normalize(q.question)));
    return found.map((d) => {
      const key = normalize(d.question);
      const dup = (d.sourceId && ids.has(d.sourceId)) || (key && texts.has(key));
      if (d.sourceId) ids.add(d.sourceId);
      if (key) texts.add(key);
      return { ...d, key: newId(), duplicate: dup, include: !dup };
    });
  }

  const updateDraft = (key, next) => setDrafts((ds) => ds.map((d) => (d.key === key ? next : d)));
  const selected = drafts.filter((d) => d.include);
  const invalid = selected.filter((d) => problems(d).length);

  async function saveDrafts() {
    const taken = new Set(bank.map((q) => q.id));
    const records = selected.map((d) => {
      let id = d.sourceId ? `q${d.sourceId}` : newId();
      if (taken.has(id)) id = `${id}-${newId().slice(0, 6)}`;
      taken.add(id);
      const options = d.options.map((o) => o.trim());
      return {
        id,
        sourceId: d.sourceId,
        question: d.question.trim(),
        options,
        answer: d.answer,
        image: d.image,
        source: `${fileName.current} · page ${d.page}`,
        createdAt: new Date().toISOString(),
      };
    });
    await putQuestions(records);
    setDrafts([]);
    setMessage(`Saved ${records.length} question(s) to the quiz bank.`);
    refresh();
  }

  function exportBank() {
    const blob = new Blob([JSON.stringify({ version: 1, questions: bank }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'questions.json';
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function importBank(file) {
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const list = (Array.isArray(data) ? data : data.questions || []).filter((q) => !problems(q).length);
      await putQuestions(list.map((q) => ({ ...q, id: q.id || newId() })));
      setMessage(`Imported ${list.length} question(s).`);
      refresh();
    } catch {
      setMessage('That file is not a valid questions.json.');
    }
  }

  async function clearAll() {
    if (!confirm(`Delete all ${bank.length} saved questions from this browser?`)) return;
    await clearQuestions();
    refresh();
  }

  return (
    <div className="page">
      <h1>Add questions from a PDF</h1>
      <p className="muted">
        Works with screenshot-style PDFs (one quiz screen per page). The correct answer is read from the green row.
        Everything runs in your browser; nothing is uploaded.
      </p>

      <label
        className={`drop ${dragOver ? 'over' : ''} ${busy ? 'disabled' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => { e.preventDefault(); setDragOver(false); handlePdf(e.dataTransfer.files[0]); }}
      >
        <input type="file" accept="application/pdf,.pdf" disabled={busy}
          onChange={(e) => { handlePdf(e.target.files[0]); e.target.value = ''; }} />
        <strong>{busy ? 'Reading PDF…' : 'Drop a PDF here or click to choose'}</strong>
      </label>

      {progress && (
        <div className="progress">
          <div className="bar"><span style={{ width: `${(progress.page / progress.total) * 100}%` }} /></div>
          <div className="small">
            {progress.page ? `${progress.stage} ${progress.page} of ${progress.total}` : progress.stage}
            <button className="link" onClick={() => abortRef.current?.abort()}>Stop</button>
          </div>
        </div>
      )}
      {message && <div className="notice">{message}</div>}

      {drafts.length > 0 && (
        <section>
          <div className="toolbar sticky">
            <span>
              <b>{selected.length}</b> of {drafts.length} selected
              {invalid.length > 0 && <span className="bad"> · {invalid.length} need fixing</span>}
            </span>
            <span className="row">
              <button onClick={() => setDrafts([])}>Discard</button>
              <button className="primary" disabled={!selected.length || invalid.length > 0} onClick={saveDrafts}>
                Save {selected.length} to quiz bank
              </button>
            </span>
          </div>
          {drafts.map((d) => (
            <QuestionEditor
              key={d.key}
              q={d}
              onChange={(next) => updateDraft(d.key, next)}
              header={
                <div className="editor-head">
                  <label className="row">
                    <input type="checkbox" checked={d.include}
                      onChange={(e) => updateDraft(d.key, { ...d, include: e.target.checked })} />
                    <b>Page {d.page}</b>
                    {d.sourceId && <span className="tag">#{d.sourceId}</span>}
                    {d.duplicate && <span className="tag warn-tag">duplicate</span>}
                  </label>
                  {d.include && problems(d).length > 0 && <span className="bad small">{problems(d).join(', ')}</span>}
                </div>
              }
            />
          ))}
        </section>
      )}

      <section>
        <div className="toolbar">
          <h2>Quiz bank ({bank.length})</h2>
          <span className="row">
            <label className="button">
              Import JSON
              <input type="file" accept=".json,application/json" hidden
                onChange={(e) => { importBank(e.target.files[0]); e.target.value = ''; }} />
            </label>
            <button disabled={!bank.length} onClick={exportBank}>Export JSON</button>
            <button className="danger" disabled={!bank.length} onClick={clearAll}>Clear all</button>
          </span>
        </div>
        {!bank.length && <p className="muted">No questions saved yet.</p>}
        {bank.map((q) =>
          editingId === q.id ? (
            <EditSaved key={q.id} q={q} onDone={() => { setEditingId(null); refresh(); }} />
          ) : (
            <div key={q.id} className="card bank-row">
              {q.image ? <img src={q.image} alt="" /> : <div className="noimg" />}
              <div className="grow">
                <div>{q.question}</div>
                <div className="small ok">✔ {q.options[q.answer]}</div>
                <div className="small muted">{q.source}</div>
              </div>
              <div className="col">
                <button onClick={() => setEditingId(q.id)}>Edit</button>
                <button className="danger" onClick={async () => { await deleteQuestion(q.id); refresh(); }}>Delete</button>
              </div>
            </div>
          )
        )}
      </section>
    </div>
  );
}

function EditSaved({ q, onDone }) {
  const [draft, setDraft] = useState(q);
  const errs = problems(draft);
  return (
    <QuestionEditor
      q={draft}
      onChange={setDraft}
      header={
        <div className="editor-head">
          <b>Editing</b>
          <span className="row">
            {errs.length > 0 && <span className="bad small">{errs.join(', ')}</span>}
            <button onClick={onDone}>Cancel</button>
            <button className="primary" disabled={errs.length > 0}
              onClick={async () => { await putQuestions([draft]); onDone(); }}>Save</button>
          </span>
        </div>
      }
    />
  );
}
