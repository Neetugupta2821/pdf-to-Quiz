import { useEffect, useState } from 'react';
import QuizPage from './pages/QuizPage.jsx';
import UploadPage from './pages/UploadPage.jsx';

// Three pages, switched by the URL hash (#/quiz, #/preset, #/upload) — no router library needed.
const current = () => {
  const hash = window.location.hash;
  if (hash.startsWith('#/upload')) return 'upload';
  if (hash.startsWith('#/preset')) return 'preset';
  return 'quiz';
};

export default function App() {
  const [page, setPage] = useState(current);
  useEffect(() => {
    const onHash = () => setPage(current());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  return (
    <>
      <header className="nav">
        <span className="brand">PDF Quiz</span>
        <nav>
          <a href="#/quiz" className={page === 'quiz' ? 'active' : ''}>Take quiz</a>
          <a href="#/preset" className={page === 'preset' ? 'active' : ''}>Already added question set</a>
          <a href="#/upload" className={page === 'upload' ? 'active' : ''}>Add questions</a>
        </nav>
      </header>
      {page === 'upload' ? <UploadPage /> : <QuizPage key={page} mode={page} />}
    </>
  );
}
