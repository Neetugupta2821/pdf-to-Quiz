import { useEffect, useState } from 'react';
import { loadBank } from '../lib/db.js';

const QUIZ_SIZE = 30;
const HISTORY_KEY = 'pdf-quiz-history';
const PRESET_HISTORY_KEY = 'pdf-quiz-preset-history';
const PRESET_DECK_KEY = 'pdf-quiz-preset-deck';

function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function withShuffledOptions(list) {
  return list.map((q) => {
    const opts = shuffle(q.options.map((text, i) => ({ text, i })));
    return { ...q, opts, correct: opts.findIndex((o) => o.i === q.answer) };
  });
}

// 30 random questions, each with its options shuffled
function buildQuiz(bank) {
  return withShuffledOptions(shuffle(bank).slice(0, QUIZ_SIZE));
}

function createFreshDeck(total) {
  const indices = Array.from({ length: total }, (_, i) => i);
  return { queue: shuffle(indices), setNumber: 0, total };
}

function readDeck(total) {
  try {
    const saved = JSON.parse(localStorage.getItem(PRESET_DECK_KEY));
    if (
      saved &&
      saved.total === total &&
      Array.isArray(saved.queue) &&
      saved.queue.every((idx) => Number.isInteger(idx) && idx >= 0 && idx < total)
    ) {
      return { queue: saved.queue, setNumber: saved.setNumber || 0, total };
    }
  } catch { /* ignore invalid stored deck */ }
  return createFreshDeck(total);
}

// Deals QUIZ_SIZE unique random indices without repeating until all questions are seen.
function drawPresetBatch(deck, total) {
  const size = Math.min(QUIZ_SIZE, total);
  const allIndices = Array.from({ length: total }, (_, i) => i);
  let queue = deck.queue.length ? deck.queue : shuffle(allIndices);
  let batch;
  let nextQueue;

  if (queue.length >= size) {
    batch = queue.slice(0, size);
    nextQueue = queue.slice(size);
  } else {
    const headSet = new Set(queue);
    const fresh = shuffle(allIndices.filter((i) => !headSet.has(i)));
    const need = size - queue.length;
    batch = shuffle([...queue, ...fresh.slice(0, need)]);
    nextQueue = fresh.slice(need);
  }

  const nextDeck = { queue: nextQueue, setNumber: deck.setNumber + 1, total };
  localStorage.setItem(PRESET_DECK_KEY, JSON.stringify(nextDeck));
  return { batch, nextDeck };
}

async function loadPresetBank() {
  const mod = await import('../lib/questions.json');
  const data = mod.default ?? mod;
  return Array.isArray(data) ? data : data.questions || [];
}

export const formatTime = (ms) => {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const mm = String(m).padStart(2, '0'), ss = String(sec).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
};

function readHistory(key) {
  try { return JSON.parse(localStorage.getItem(key)) || []; } catch { return []; }
}

export default function QuizPage({ mode = 'quiz' }) {
  const isPreset = mode === 'preset';
  const historyKey = isPreset ? PRESET_HISTORY_KEY : HISTORY_KEY;

  const [bank, setBank] = useState(null);
  const [deck, setDeck] = useState(null);
  const [quiz, setQuiz] = useState(null); // { questions, answers, index, startedAt, finishedAt, setNumber }
  const [now, setNow] = useState(Date.now());
  const [history, setHistory] = useState(() => readHistory(historyKey));

  useEffect(() => {
    let active = true;
    const loader = isPreset ? loadPresetBank() : loadBank().then((b) => b.questions);
    loader.then((questions) => {
      if (!active) return;
      setBank(questions);
      if (isPreset) setDeck(readDeck(questions.length));
    });
    return () => { active = false; };
  }, [isPreset]);

  useEffect(() => {
    if (!quiz || quiz.finishedAt) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [quiz]);

  if (!bank || (isPreset && !deck)) return <div className="page"><p className="muted">Loading…</p></div>;

  const startNewQuiz = () => {
    let questions;
    let setNumber = null;
    if (isPreset) {
      const { batch, nextDeck } = drawPresetBatch(deck, bank.length);
      setDeck(nextDeck);
      setNumber = nextDeck.setNumber;
      questions = withShuffledOptions(batch.map((idx) => bank[idx]));
    } else {
      questions = buildQuiz(bank);
    }
    setQuiz({
      questions,
      answers: Array(questions.length).fill(null),
      index: 0,
      startedAt: Date.now(),
      finishedAt: null,
      setNumber,
    });
    setNow(Date.now());
    window.scrollTo(0, 0);
  };

  const retrySameQuestions = () => {
    setQuiz({
      ...quiz,
      questions: withShuffledOptions(quiz.questions),
      answers: Array(quiz.questions.length).fill(null),
      index: 0,
      startedAt: Date.now(),
      finishedAt: null,
    });
    setNow(Date.now());
    window.scrollTo(0, 0);
  };

  const resetDeck = () => {
    const fresh = createFreshDeck(bank.length);
    localStorage.setItem(PRESET_DECK_KEY, JSON.stringify(fresh));
    setDeck(fresh);
  };

  if (!quiz) {
    return (
      <div className="page narrow">
        <h1>{isPreset ? 'Already added question set' : 'Take the quiz'}</h1>
        {bank.length === 0 ? (
          <div className="card">
            <p>There are no questions yet.</p>
            {!isPreset && <a className="button primary" href="#/upload">Add questions from a PDF</a>}
          </div>
        ) : (
          <div className="card center">
            <p className="big">{Math.min(QUIZ_SIZE, bank.length)} questions</p>
            <p className="muted">
              {isPreset ? (
                <>
                  Set #{deck.setNumber + 1} · Picked at random from {bank.length} questions in <code>questions.json</code>
                  {' '}({deck.queue.length || bank.length} unseen left in this round). A timer starts when you begin.
                </>
              ) : (
                <>
                  Picked at random from {bank.length} in the bank. A timer starts when you begin.
                  {bank.length < QUIZ_SIZE && ` (The bank has fewer than ${QUIZ_SIZE}, so you get all of them.)`}
                </>
              )}
            </p>
            <div className="result-actions">
              <button className="primary large" onClick={startNewQuiz}>Start quiz</button>
              {isPreset && deck.setNumber > 0 && (
                <button onClick={resetDeck}>Reset & reshuffle all</button>
              )}
            </div>
          </div>
        )}
        {history.length > 0 && (
          <div className="card">
            <h3>Recent attempts on this device</h3>
            <table className="history">
              <tbody>
                {history.map((h, i) => (
                  <tr key={i}>
                    <td>{new Date(h.date).toLocaleString()}</td>
                    <td><b>{h.score}/{h.total}</b></td>
                    <td>{formatTime(h.ms)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <button className="link" onClick={() => { localStorage.removeItem(historyKey); setHistory([]); }}>Clear history</button>
          </div>
        )}
      </div>
    );
  }

  const { questions, answers, index } = quiz;

  if (quiz.finishedAt) {
    const ms = quiz.finishedAt - quiz.startedAt;
    const score = questions.filter((q, i) => answers[i] === q.correct).length;
    const pct = Math.round((score / questions.length) * 100);
    return (
      <div className="page narrow">
        <div className="card center result">
          <p className="muted">{isPreset ? `Set #${quiz.setNumber} · Your score` : 'Your score'}</p>
          <p className="score">{score}<span>/{questions.length}</span></p>
          <p className="big">{score} of {questions.length} answers correct</p>
          <p className="big">{pct}%</p>
          <p>Time taken: <b>{formatTime(ms)}</b></p>
          <p className="small muted">{answers.filter((a) => a === null).length} unanswered</p>
          <div className="result-actions">
            <button className="large" onClick={retrySameQuestions}>Attempt same questions again</button>
            <button className="primary large" onClick={startNewQuiz}>
              {isPreset ? `Continue to next quiz (next ${Math.min(QUIZ_SIZE, bank.length)})` : 'New quiz'}
            </button>
          </div>
          <button className="link" onClick={() => setQuiz(null)}>Back</button>
        </div>
        <h2>Review</h2>
        {questions.map((q, i) => {
          const right = answers[i] === q.correct;
          return (
            <div key={i} className={`card review ${right ? 'right' : 'wrong'}`}>
              <div className="small">{i + 1}. {right ? '✔ Correct' : answers[i] === null ? '— Not answered' : '✘ Wrong'}</div>
              {q.image && <img src={q.image} alt="" />}
              <p><b>{q.question}</b></p>
              {q.opts.map((o, j) => (
                <div key={j} className={`opt static ${j === q.correct ? 'correct' : ''} ${j === answers[i] && !right ? 'chosen-wrong' : ''}`}>
                  <span className="letter">{String.fromCharCode(65 + j)}</span>{o.text}
                </div>
              ))}
            </div>
          );
        })}
      </div>
    );
  }

  const q = questions[index];
  const answeredCount = answers.filter((a) => a !== null).length;
  const go = (i) => setQuiz({ ...quiz, index: i });
  const choose = (j) => setQuiz({ ...quiz, answers: answers.map((a, k) => (k === index ? j : a)) });
  const submit = () => {
    const left = questions.length - answeredCount;
    if (left && !confirm(`${left} question(s) not answered. Submit anyway?`)) return;
    const finishedAt = Date.now();
    const score = questions.filter((qq, i) => answers[i] === qq.correct).length;
    const next = [{ date: finishedAt, score, total: questions.length, ms: finishedAt - quiz.startedAt }, ...history].slice(0, 10);
    localStorage.setItem(historyKey, JSON.stringify(next));
    setHistory(next);
    setQuiz({ ...quiz, finishedAt });
    window.scrollTo(0, 0);
  };

  return (
    <div className="page narrow">
      <div className="quiz-top">
        <span>{isPreset ? `Set #${quiz.setNumber} · ` : ''}Question <b>{index + 1}</b> / {questions.length}</span>
        <span className="timer">⏱ {formatTime(now - quiz.startedAt)}</span>
      </div>
      <div className="dots">
        {questions.map((_, i) => (
          <button key={i} className={`dot ${i === index ? 'current' : ''} ${answers[i] !== null ? 'done' : ''}`} onClick={() => go(i)}>
            {i + 1}
          </button>
        ))}
      </div>
      <div className="card">
        {q.image && <img className="q-img" src={q.image} alt="" />}
        <p className="q-text">{q.question}</p>
        {q.opts.map((o, j) => (
          <button key={j} className={`opt ${answers[index] === j ? 'selected' : ''}`} onClick={() => choose(j)}>
            <span className="letter">{String.fromCharCode(65 + j)}</span>{o.text}
          </button>
        ))}
      </div>
      <div className="toolbar">
        <button disabled={index === 0} onClick={() => go(index - 1)}>← Previous</button>
        {index < questions.length - 1 && (
          <button className="primary" onClick={() => go(index + 1)}>Next →</button>
        )}
      </div>
      <div className="center">
        <button className="primary large" onClick={submit}>
          Submit answers ({answeredCount}/{questions.length} answered)
        </button>
      </div>
    </div>
  );
}
