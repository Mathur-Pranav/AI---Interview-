/**
 * Cloud DevOps Hub — Lightweight Zero-Dependency Server
 * Serves the static 7-screen SPA and implements the InterviewX-compatible API contract:
 *   POST /api/register
 *   POST /api/progress
 *   POST /api/extract-resume
 *   POST /api/interview   (action: "questions" | "feedback" | "compare")
 *
 * Optional Gemini Integration:
 *   Set GEMINI_API_KEY in your environment to upgrade question generation,
 *   feedback scoring, and retry comparison with live Gemini responses.
 *   When unset, the client falls back cleanly to window.CDHEngine.
 */

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = Number(process.env.PORT || 3000);
const ROOT = __dirname;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || "";
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".ico": "image/x-icon"
};

const sessions = new Map();

function sendJson(res, status, data) {
  const payload = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(payload),
    "X-Frame-Options": "DENY",
    "Permissions-Policy": "camera=(self), microphone=(self)"
  });
  res.end(payload);
}

function readBody(req, limitBytes = 7 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limitBytes) {
        reject(new Error("Payload too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

async function callGeminiJson(promptText) {
  if (!GEMINI_API_KEY) return null;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: promptText }] }],
      generationConfig: { responseMimeType: "application/json" }
    })
  });
  if (!res.ok) return null;
  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function handleApi(req, res, pathname) {
  let body;
  try {
    body = await readBody(req);
  } catch (err) {
    return sendJson(res, 400, { error: err.message });
  }

  if (pathname === "/api/register") {
    const participantId = crypto.randomUUID();
    const sessionId = crypto.randomUUID();
    sessions.set(sessionId, {
      participantId,
      name: String(body.name || "").slice(0, 120),
      experience: String(body.experience || ""),
      createdAt: new Date().toISOString(),
      progress: 0
    });
    return sendJson(res, 200, { ok: true, participantId, sessionId });
  }

  if (pathname === "/api/progress") {
    const rec = sessions.get(body.sessionId);
    if (rec) {
      rec.progress = Number(body.cursor || 0);
      rec.total = Number(body.total || 15);
      rec.updatedAt = new Date().toISOString();
    }
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === "/api/extract-resume") {
    // Lightweight plain-text fallback for UTF-8 PDFs or uploaded content;
    // plug in `pdf-parse` if you need full compressed binary PDF extraction.
    const raw = Buffer.from(String(body.contentBase64 || ""), "base64").toString("utf8");
    const printable = raw.replace(/[^\x20-\x7E\n\r\t]/g, " ").replace(/\s{2,}/g, " ").trim();
    if (printable.length > 80 && !printable.startsWith("%PDF")) {
      return sendJson(res, 200, { ok: true, text: printable.slice(0, 10000) });
    }
    return sendJson(res, 200, { ok: false, text: "" });
  }

  if (pathname === "/api/interview") {
    const action = body.action;

    if (action === "questions" && GEMINI_API_KEY) {
      const prompt = [
        "You are Riya, a senior Cloud & DevOps technical interviewer at Cloud DevOps Hub.",
        "Questions 1-5 must be about the candidate's resume. Questions 6-15 must be the 10 most commonly asked interview questions for the Role, at the difficulty of the Experience level.",
        "Return strict JSON with keys: openingMessage (string), questions (array of 15 objects with id, coreIndex, number, round (1-3), skill, text, hint, isProbe:false).",
        `Role: ${body.setup?.role || "Cloud & DevOps Engineer"}`,
        `Experience: ${body.setup?.experience || "2-4 years"}`,
        `Interview type: ${body.setup?.interviewType || "Technical + System Design"}`,
        `Job description:\n${String(body.setup?.jd || "").slice(0, 3000)}`,
        `Resume:\n${String(body.setup?.resume || "").slice(0, 3000)}`
      ].join("\n\n");
      const out = await callGeminiJson(prompt).catch(() => null);
      if (out && Array.isArray(out.questions) && out.questions.length >= 10) {
        return sendJson(res, 200, out);
      }
    }

    if (action === "feedback" && GEMINI_API_KEY) {
      const prompt = [
        "Score this Cloud & DevOps mock interview in strict JSON matching keys:",
        "overallScore (0-100), verdict, recruiterRisk (Low|Medium|High), roleReadiness (0-100), completionRate (0-100), credibleRate (0-100), evidenceCoverage (0-100),",
        "competencies ({relevance, structure, clarity, evidence}), distribution ({strong, credible, weak, irrelevant, skipped}), totalQuestions,",
        "strengths (3 strings), improvements (3 strings), memoryNote (string),",
        "evidenceMap (array of {requirement, importance, status (Proved|Partial|Missing), evidence, nextAction}),",
        "reviews (array matching each answer with {id, number, round, isProbe, skill, question, answer, skipped, score, quality, relevance, structure, clarity, evidence, missingSignals, feedback, strongerApproach}),",
        "weakestId (string), sevenDayPlan (7 objects of {day, task}).",
        `Setup: ${JSON.stringify(body.setup || {})}`,
        `Answers: ${JSON.stringify(body.answers || [])}`
      ].join("\n");
      const out = await callGeminiJson(prompt).catch(() => null);
      if (out && typeof out.overallScore === "number") {
        return sendJson(res, 200, out);
      }
    }

    if (action === "compare" && GEMINI_API_KEY) {
      const prompt = [
        "Compare the original vs retried Cloud/DevOps interview answer. Return strict JSON:",
        "{ beforeScore, afterScore, delta, improvedList (array of strings), verdict (string), updatedFeedback (string) }",
        `Question: ${body.original?.question || ""}`,
        `Original Score: ${body.original?.score || 0}`,
        `Original Answer: ${body.original?.answer || ""}`,
        `Retried Answer: ${body.retryText || ""}`
      ].join("\n");
      const out = await callGeminiJson(prompt).catch(() => null);
      if (out && typeof out.afterScore === "number") {
        return sendJson(res, 200, out);
      }
    }

    // Returning 204 tells the SPA cleanly to execute its built-in CDHEngine
    return sendJson(res, 200, { fallback: true });
  }

  return sendJson(res, 404, { error: "Not found" });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const pathname = decodeURIComponent(url.pathname);

  if (req.method === "POST" && pathname.startsWith("/api/")) {
    return handleApi(req, res, pathname);
  }

  let filePath = path.join(ROOT, pathname === "/" ? "index.html" : pathname);
  const resolved = path.resolve(filePath);
  if (!resolved.startsWith(path.resolve(ROOT))) {
    res.writeHead(403);
    return res.end("Forbidden");
  }

  fs.stat(resolved, (err, stat) => {
    const target = !err && stat.isFile() ? resolved : path.join(ROOT, "index.html");
    const ext = path.extname(target).toLowerCase();
    res.writeHead(200, {
      "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
      "X-Frame-Options": "DENY",
      "Permissions-Policy": "camera=(self), microphone=(self)"
    });
    fs.createReadStream(target).pipe(res);
  });
});

server.listen(PORT, () => {
  console.log(`Cloud DevOps Hub Interview Room running at http://localhost:${PORT}`);
  console.log(
    GEMINI_API_KEY
      ? `Gemini live mode ENABLED (${GEMINI_MODEL})`
      : "Running with built-in CDHEngine (set GEMINI_API_KEY for live Gemini mode)"
  );
});
