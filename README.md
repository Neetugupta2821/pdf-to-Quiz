# PDF Quiz

A small two-page web app (React + Vite):

1. **Add questions** (`#/upload`): drop in a PDF of quiz screenshots. The app pulls out each question's photo, question text, answer options and the correct answer, which is the **green** row. You review and fix the results, then save them to the quiz bank.
2. **Take quiz** (`#/quiz`): anyone can start a quiz of **30 random questions** with the answer options shuffled. A timer runs from the start. After submitting, they see their **score, percentage and time taken**, plus a review of every question showing their answer and the correct one.

There is no server and no database to set up. Everything runs in the browser.

---

## 1. Requirements

- **Node.js 20.19+ or 22.12+** (Vite 7 needs one of these). Check with `node -v`.
- An internet connection **the first time you read a PDF**. The OCR engine downloads its English and Portuguese language data (about 15 MB) from the tesseract.js CDN. The browser then caches it.

## 2. Start the project

```bash
cd quiz-app
npm install
npm run dev
```

Open the address it prints (usually http://localhost:5173).

## 3. Add questions from a PDF

1. Click **Add questions** and drop in your PDF (or click to choose it).
2. Wait while each page is read. It takes about 2–5 seconds per page, so roughly 2–4 minutes for 45 pages. You can press **Stop** to keep only the pages read so far.
3. Review the list:
   - Fix any OCR typos in the question or options.
   - The radio button marks the correct answer. Change it if needed.
   - Pages flagged **duplicate** (same `#ID` or same question text as an earlier one) are unticked. Tick them if you still want them.
   - Pages with a ⚠ warning need a look.
4. Click **Save N to quiz bank**.

The bank is stored in this browser (IndexedDB). You can add more PDFs later, and they are added to the same bank. Saved questions can be edited or deleted at the bottom of the page.

## 4. Take the quiz

Click **Take quiz**, then **Start quiz**. If the bank has fewer than 30 questions, the quiz uses all of them. Recent attempts (date, score, time) are listed on the start screen. They are stored only on that device.

## 5. Let other people take the quiz (publish)

The bank lives in *your* browser, so other people's devices can't see it until you publish it:

1. On **Add questions**, click **Export JSON**. This downloads `questions.json`, with the images included.
2. Replace `public/questions.json` in this project with that file.
3. Build the site:
   ```bash
   npm run build
   ```
4. Upload the **`dist/`** folder to any static host (Netlify, Vercel, GitHub Pages, Cloudflare Pages, or any web server / nginx).

Visitors who have no bank of their own get the questions from `questions.json`. To update the questions later, export again, replace the file and rebuild.

To check the built version locally, run `npm run preview`.

> Note: in a static deployment the **Add questions** page is visible to everyone, but anything a visitor adds stays in *their* browser only. It cannot change what other people see. If you later need logins, a shared online bank, or saved scores for all users, add a small backend (for example Django + an API) and point `src/lib/db.js` at it.

## 6. How the extraction works

The PDF pages are screenshots, so there is no text layer to copy. The app reads each page in four steps:

1. **pdf.js** renders each page to an image (2× size for sharp text).
2. **`src/lib/segment.js`** finds the parts of the screen by colour:
   - the photo: the block just above the blue "Comments / Explanation" bars
   - the question: the light-grey box
   - the options: the rows below it, between two thin divider lines
   - the correct answer: the option row with a **green** background
3. **tesseract.js** (OCR) reads the question, the options and the `#ID` number. Text on green or dark rows is converted to black on white first, so it reads cleanly.
4. The photo is saved as a compressed JPEG inside the question.

This is tuned for this screenshot layout (bomcondutor-style quiz screens). A PDF with a very different layout may need the colour rules in `segment.js` adjusted.

## 7. Project structure

```
quiz-app/
├─ index.html
├─ package.json
├─ vite.config.js
├─ public/
│  └─ questions.json         published question bank (empty by default)
└─ src/
   ├─ main.jsx               entry point
   ├─ App.jsx                header + the two pages (hash routing)
   ├─ styles.css
   ├─ pages/
   │  ├─ UploadPage.jsx      PDF upload, review, save, import/export
   │  └─ QuizPage.jsx        30-question quiz, timer, results, review
   ├─ components/
   │  └─ QuestionEditor.jsx  editable question card
   └─ lib/
      ├─ extract.js          PDF → draft questions (pdf.js + segment + OCR)
      ├─ segment.js          finds photo/question/options/green answer by colour
      ├─ ocr.js              tesseract.js wrapper + image clean-up
      └─ db.js               IndexedDB storage + loading public/questions.json
```

## 8. Common changes

| What | Where |
|---|---|
| Number of questions per quiz | `QUIZ_SIZE` in `src/pages/QuizPage.jsx` |
| OCR languages | `createWorker(['por', 'eng'], …)` in `src/lib/ocr.js` |
| Photo size / quality | `PHOTO_MAX_WIDTH` and `toDataURL(..., 0.82)` in `src/lib/extract.js` |

## 9. Troubleshooting

- **Stuck on "Loading text reader…"**: the OCR language files couldn't download. Check your internet connection or firewall, then try again.
- **A question has the wrong correct answer**: the original screenshot must show the correct option in green. Fix it with the radio button before saving.
- **Start over**: use **Clear all** on the Add questions page, or clear the site data in your browser settings.

## Content note

Questions and photos copied from someone else's quiz site belong to that site. Personal study is fine. Before publishing the quiz publicly, get permission or replace the content.
