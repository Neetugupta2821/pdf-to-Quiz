// Editable card for one question: fix OCR typos, pick the correct answer, add/remove options.
export default function QuestionEditor({ q, onChange, header }) {
  const set = (patch) => onChange({ ...q, ...patch });
  const setOption = (i, text) => set({ options: q.options.map((o, j) => (j === i ? text : o)) });
  const removeOption = (i) => {
    const options = q.options.filter((_, j) => j !== i);
    const answer = q.answer === i ? -1 : q.answer > i ? q.answer - 1 : q.answer;
    set({ options, answer });
  };

  return (
    <div className="card editor">
      {header}
      {q.warnings?.length > 0 && <div className="warn">⚠ {q.warnings.join(' · ')}</div>}
      <div className="editor-body">
        {q.image ? (
          <div className="editor-img">
            <img src={q.image} alt="" />
            <button className="link" onClick={() => set({ image: null })}>Remove image</button>
          </div>
        ) : null}
        <div className="editor-fields">
          <label className="small">Question</label>
          <textarea rows={3} value={q.question} onChange={(e) => set({ question: e.target.value })} />
          <label className="small">Options (select the correct one)</label>
          {q.options.map((opt, i) => (
            <div key={i} className={`opt-row ${q.answer === i ? 'is-correct' : ''}`}>
              <input type="radio" checked={q.answer === i} onChange={() => set({ answer: i })} title="Correct answer" />
              <input type="text" value={opt} onChange={(e) => setOption(i, e.target.value)} />
              <button className="icon" onClick={() => removeOption(i)} title="Remove option">✕</button>
            </div>
          ))}
          <button className="link" onClick={() => set({ options: [...q.options, ''] })}>+ Add option</button>
        </div>
      </div>
    </div>
  );
}

export function problems(q) {
  const p = [];
  if (!q.question?.trim()) p.push('no question text');
  if ((q.options || []).filter((o) => o.trim()).length < 2) p.push('needs 2+ options');
  if (!(q.answer >= 0 && q.answer < q.options.length)) p.push('no correct answer');
  return p;
}
