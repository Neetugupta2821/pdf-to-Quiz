import { useEffect, useState } from 'react';
import QuizPage from './pages/QuizPage.jsx';
import UploadPage from './pages/UploadPage.jsx';

// Two pages, switched by the URL hash (#/quiz, #/upload) — no router library needed.
const current = () => (window.location.hash.startsWith('#/upload') ? 'upload' : 'quiz');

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
          <a href="#/upload" className={page === 'upload' ? 'active' : ''}>Add questions</a>
        </nav>
      </header>
      {page === 'upload' ? <UploadPage /> : <QuizPage />}
    </>
  );
}
