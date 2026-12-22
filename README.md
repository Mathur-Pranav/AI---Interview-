# Cloud DevOps Hub — AI Interview Practice Room

A 7-screen AI mock interview web app modeled on the exact structure and logic of `interviewx.in`, rebranded with **Cloud DevOps Hub**'s visual identity (vibrant orange `#f55200`, deep obsidian `#0b0d12`, emerald live accents `#18b86a`, `Outfit` + `Inter` + `JetBrains Mono`) and community referrals to `https://www.clouddevopshub.com/`.

## Features (Exact Logic Preserved)
1. **Landing Screen (12 sections)**: Hero with live preview card & floating score badge, dark value strip, 3-tile problem bento, assessment solution card, 3-step How It Works, experience showcase, audience cards, dark Why section, community metrics card, Cloud DevOps Hub ecosystem hub diagram, FAQ accordion, and final CTA + footer.
2. **No-Password Registration**: Captures profile details, consent checkbox, and honeypot validation.
3. **Interview Setup**: Target role, experience level, interview focus, JD & résumé (50-char minimum with live counters), `.txt`/`.md`/`.pdf` upload, plus 4 one-click Cloud/DevOps presets.
4. **Device & Voice Check**: Private local camera preview (never uploaded/recorded), live mic meter, and Indian/American English voice preview.
5. **Loading Screen**: Tailors 15 questions across 3 rounds against your JD & résumé.
6. **Live Mock Interview**:
   - AI Interviewer avatar (**Aarav**) with `speaking` / `listening` / `thinking` / `ready` states.
   - Browser TTS + SpeechRecognition dictation + editable transcript + `sessionStorage` draft persistence (6-hour TTL).
   - **Adaptive Follow-Up Engine**: On core questions #6+ (`maxProbes: 3`), automatically probes when an answer is `< 70` words, lacks a personal action verb, or lacks a measurable metric.
7. **Coaching Report & Answer Retry Lab**:
   - Overall score ring, Role Readiness %, Recruiter Risk badge, 3 diagnostic donuts, quality distribution stack, 4-axis SVG radar chart, Top 3 strengths & priorities, **Role Evidence Map**, **7-Day Action Plan**, question-by-question accordion, **Answer Retry Lab** (before/after delta comparison), and printable report view.

## Run Locally (Zero Dependencies)
```bash
node server.js
```
Open `http://localhost:3000`.

### Optional: Live Gemini API Mode
Set `GEMINI_API_KEY` before starting the server to upgrade question generation, feedback scoring, and retry comparisons with live Gemini responses (otherwise the built-in `engine.js` runs 100% locally):
```powershell
$env:GEMINI_API_KEY="YOUR_KEY"
node server.js
```
