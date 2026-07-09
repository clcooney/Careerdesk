import React, { useState, useEffect, useCallback, useRef } from "react";
import mammoth from "mammoth";
import {
  Briefcase, Search, FileEdit, Users, Plus, X, Loader2, ExternalLink, Trash2,
  Sparkles, Copy, Check, MessageSquare, Calendar as CalendarIcon, ChevronLeft,
  ChevronRight, Bell, CalendarPlus, ChevronDown, AlertCircle, FileText, Pencil,
  Upload, GraduationCap, ClipboardList, Image as ImageIcon, Key,
} from "lucide-react";

/* ---------- design tokens (clean, indigo, light) ---------- */
const C = {
  page: "#F5F6FB",
  panel: "#FFFFFF",
  border: "#E4E6F1",
  borderStrong: "#D3D6E8",
  ink: "#1D2030",
  muted: "#68708A",
  faint: "#9CA2B8",
  primary: "#4F46E5",
  primaryHover: "#4338CA",
  primaryTint: "#EEF0FF",
  slate: "#2F6FE0",
  slateTint: "#EAF1FD",
  amber: "#C2790C",
  amberTint: "#FBF0DF",
  green: "#0E9166",
  greenTint: "#E6F6EF",
  rust: "#D6402A",
  rustTint: "#FBEAE7",
  orange: "#C1631E",
  orangeTint: "#FBEFE3",
  gray: "#6B7280",
  grayTint: "#F0F1F6",
};

const FONT_LINK_ID = "careerdesk-fonts";
function useFonts() {
  useEffect(() => {
    if (document.getElementById(FONT_LINK_ID)) return;
    const link = document.createElement("link");
    link.id = FONT_LINK_ID;
    link.rel = "stylesheet";
    link.href = "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=IBM+Plex+Mono:wght@400;500&display=swap";
    document.head.appendChild(link);
  }, []);
}

const STATUS = {
  saved: { label: "Saved", color: C.gray, tint: C.grayTint },
  applied: { label: "Applied", color: C.amber, tint: C.amberTint },
  interview: { label: "Interviewing", color: C.slate, tint: C.slateTint },
  offer: { label: "Offer", color: C.green, tint: C.greenTint },
  rejected: { label: "Rejected", color: C.rust, tint: C.rustTint },
};
const STATUS_ORDER = ["saved", "applied", "interview", "offer", "rejected"];

const CSTATUS = {
  not_yet: { label: "Not Yet Contacted", color: C.gray, tint: C.grayTint },
  requested: { label: "Requested", color: C.amber, tint: C.amberTint },
  scheduled: { label: "Scheduled", color: C.slate, tint: C.slateTint },
  completed: { label: "Completed", color: C.green, tint: C.greenTint },
  follow_up: { label: "Follow-Up Needed", color: C.orange, tint: C.orangeTint },
  no_response: { label: "No Response", color: C.rust, tint: C.rustTint },
};
const CSTATUS_ORDER = ["not_yet", "requested", "scheduled", "completed", "follow_up", "no_response"];

const EVENT_TYPE = {
  applied: { label: "Application submitted", color: C.amber },
  interview: { label: "Informational interview", color: C.slate },
  reminder: { label: "Coach reminder", color: C.rust },
  custom: { label: "Your event", color: C.primary },
};

/* ---------- Claude API helpers ---------- */
function extractJSON(text) {
  const cleaned = text.replace(/```json|```/g, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {}
  const objStart = cleaned.indexOf("{");
  const objEnd = cleaned.lastIndexOf("}");
  if (objStart !== -1 && objEnd > objStart) {
    try {
      return JSON.parse(cleaned.slice(objStart, objEnd + 1));
    } catch {}
  }
  const arrStart = cleaned.indexOf("[");
  const arrEnd = cleaned.lastIndexOf("]");
  if (arrStart !== -1 && arrEnd > arrStart) {
    return JSON.parse(cleaned.slice(arrStart, arrEnd + 1));
  }
  throw new Error(`No valid JSON found in response: "${cleaned.slice(0, 120)}${cleaned.length > 120 ? "…" : ""}"`);
}

// Strips characters that can break fetch's UTF-8 encoding of the request body —
// most commonly stray/unpaired Unicode surrogates from copy-pasting out of PDFs
// or Word docs, plus stray control characters. Without this, one bad character
// anywhere in the resume, job posting, or a coach resource can fail the whole
// request with an opaque low-level error.
function sanitizeText(str) {
  if (!str) return "";
  return str
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/g, "") // lone high surrogate
    .replace(/(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "") // lone low surrogate
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, ""); // stray control chars (keep \n, \t)
}

// This app runs as a plain static site with no backend — each visitor supplies
// their own Anthropic API key (stored only in their own browser's localStorage)
// and the browser calls Anthropic's API directly, using the header Anthropic
// provides specifically for this "bring your own key" pattern.
async function parseApiError(res) {
  let msg = `API error ${res.status}`;
  try {
    const errBody = await res.json();
    if (errBody?.error?.message) msg += `: ${errBody.error.message}`;
  } catch {}
  if (res.status === 401) {
    msg = 'Your Anthropic API key was rejected — double-check it\'s correct and active under "API Key" (top right).';
  }
  return msg;
}

let ACTIVE_API_KEY = "";
function setActiveApiKey(key) {
  ACTIVE_API_KEY = (key || "").trim();
}

async function callClaude(prompt, { json = false, maxTokens = 1800 } = {}) {
  if (!ACTIVE_API_KEY) {
    throw new Error('No Anthropic API key set — add one under "API Key" (top right) to use AI features.');
  }
  const safePrompt = sanitizeText(prompt);
  let res;
  try {
    res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": ACTIVE_API_KEY,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true",
      },
      body: JSON.stringify({ model: "claude-sonnet-5", max_tokens: maxTokens, messages: [{ role: "user", content: safePrompt }] }),
    });
  } catch (e) {
    throw new Error("Couldn't send that text — it may contain a character that isn't valid text (common after copying from a PDF). Try pasting it as plain text and try again.");
  }
  if (!res.ok) {
    throw new Error(await parseApiError(res));
  }
  const data = await res.json();
  const text = (data.content || []).map((b) => (b.type === "text" ? b.text : "")).filter(Boolean).join("\n");
  if (json) return extractJSON(text);
  return text;
}

// Runs a JSON prompt, and if the response is missing a valid tailoring/suggestions
// payload, retries once before giving up. This is the core fix for suggestions
// silently failing to appear.
async function callClaudeWithTailoringRetry(prompt, validate, options = {}) {
  let result = await callClaude(prompt, { json: true, ...options });
  if (!validate(result)) {
    result = await callClaude(prompt, { json: true, ...options });
  }
  return result;
}

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}
function fmtDate(iso) {
  if (!iso) return "";
  return new Date(iso + (iso.length === 10 ? "T00:00:00" : "")).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}
function toISODate(d) {
  return d.toISOString().slice(0, 10);
}
function addDays(isoDate, n) {
  const d = new Date(isoDate + "T00:00:00");
  d.setDate(d.getDate() + n);
  return toISODate(d);
}

// Builds the shared "background knowledge" block from the user's coach resources.
// This gets appended to every ATS-related prompt so suggestions reflect the
// coach's own methodology, not just generic ATS advice.
function buildCoachContext(resources) {
  if (!resources || resources.length === 0) return "";
  const combined = resources
    .map((r) => `--- ${r.name} ---\n${r.text}`)
    .join("\n\n")
    .slice(0, 4000);
  return `\n\nCAREER COACH REFERENCE MATERIAL (the candidate's own career coach provided this — weight its specific advice, frameworks, and phrasing preferences alongside standard ATS best practice, and prefer it when the two disagree on style):\n"""\n${combined}\n"""`;
}

/* ---------- shared UI ---------- */
const inputStyle = {
  background: "#FFFFFF",
  border: `1px solid ${C.border}`,
  borderRadius: 6,
  color: C.ink,
  padding: "9px 11px",
  fontSize: 14,
  fontFamily: "Inter, sans-serif",
  boxSizing: "border-box",
  width: "100%",
};
const labelStyle = { color: C.ink, fontSize: 13, fontFamily: "Inter, sans-serif", fontWeight: 600, display: "block", marginBottom: 5 };

function Field({ label, children }) {
  return (
    <div>
      <label style={labelStyle}>{label}</label>
      {children}
    </div>
  );
}

function Pill({ status, table }) {
  const s = table[status];
  return (
    <span style={{ display: "inline-flex", alignItems: "center", fontFamily: "Inter, sans-serif", fontSize: 12, fontWeight: 600, color: s.color, background: s.tint, borderRadius: 20, padding: "3px 10px" }}>
      {s.label}
    </span>
  );
}

function PrimaryButton({ children, onClick, disabled, icon: Icon, style, type = "solid" }) {
  const solid = type === "solid";
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      style={{
        background: disabled ? "#C7C9E6" : solid ? C.primary : "#FFFFFF",
        color: solid ? "#FFFFFF" : C.primary,
        border: solid ? "none" : `1px solid ${C.border}`,
        borderRadius: 8,
        padding: "10px 18px",
        fontWeight: 600,
        fontSize: 14,
        cursor: disabled ? "default" : "pointer",
        display: "inline-flex",
        alignItems: "center",
        gap: 7,
        fontFamily: "Inter, sans-serif",
        whiteSpace: "nowrap",
        ...style,
      }}
    >
      {Icon && <Icon size={15} />}
      {children}
    </button>
  );
}

function Panel({ children, style }) {
  return <div style={{ background: C.panel, border: `1px solid ${C.border}`, borderRadius: 10, padding: 18, marginBottom: 14, ...style }}>{children}</div>;
}

function Modal({ title, onClose, children, width = 600 }) {
  return (
    <div
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      style={{ position: "fixed", inset: 0, background: "rgba(29,32,48,0.45)", display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "5vh 16px", zIndex: 100, overflowY: "auto" }}
    >
      <div style={{ background: "#FFFFFF", borderRadius: 12, width: "100%", maxWidth: width, boxShadow: "0 20px 60px rgba(29,32,48,0.25)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "20px 24px", borderBottom: `1px solid ${C.border}` }}>
          <h2 style={{ fontFamily: "Inter, sans-serif", fontWeight: 700, fontSize: 20, color: C.ink, margin: 0 }}>{title}</h2>
          <button onClick={onClose} style={{ background: "none", border: "none", color: C.faint, cursor: "pointer", padding: 4 }}><X size={20} /></button>
        </div>
        <div style={{ padding: 24 }}>{children}</div>
      </div>
    </div>
  );
}

function ErrorNote({ children }) {
  return (
    <div style={{ color: C.rust, fontSize: 12.5, marginTop: 8, display: "flex", gap: 6, alignItems: "flex-start", lineHeight: 1.5 }}>
      <AlertCircle size={13} style={{ marginTop: 1, flexShrink: 0 }} /> <span>{children}</span>
    </div>
  );
}

// Shared rules injected into every tailoring prompt so the model reframes
// only what's actually in the resume, never invents content.
const GROUNDING_RULE = `CRITICAL RULE: Only reframe, reprioritize, and rephrase content that is literally present in the candidate's resume. Never invent, estimate, or infer skills, tools, employers, titles, metrics, years of experience, or certifications that are not explicitly in the resume text. If the job posting wants something the resume doesn't support, note it under "gaps" — never add it anywhere else.`;

const TAILORING_SCHEMA = `"matchScore" (integer 0-100),
"headline" (a professional headline/title line, MAXIMUM 5 WORDS, like a resume title, built only from roles, scope, and specialties already reflected in the resume — no invented titles. Make every word count: clear, concise, and compelling, with no filler words),
"executiveSummary" (EXACTLY 2 sentences, written in resume voice with no "I", positioning the candidate's real background toward this job's stated priorities — every claim must be traceable to the resume text. Make it clear, concise, and compelling: strong active verbs, no vague filler or generic corporate-speak, every word earning its place),
"coreStrengths" (array of EXACTLY 9 short strength phrases, 3-6 words each, each grounded in something literally in the resume — a role, responsibility, tool, or accomplishment — phrased using the job posting's own terminology wherever the resume genuinely supports it. Each phrase should be clear, concise, and compelling — punchy and specific rather than generic buzzwords),
"technicalSkills" ({ "skills": array of strings, "certifications": array of strings } — pulled and reprioritized ONLY from skills/certifications already present in the resume, ordered to foreground what's most relevant to this posting; never add a skill or certification that isn't already in the resume),
"gaps" (array of up to 4 short strings — honest, specific notes on requirements in the job posting the resume does not currently support, for the candidate's own awareness, not to be fabricated into the resume)`;

// Defensively coerces a value that should be plain text into a safe string,
// even if the model occasionally nests an object where a string was expected —
// this is what stands between a malformed API response and a React crash.
function asText(v) {
  if (v == null) return "";
  if (typeof v === "string") return v;
  if (typeof v === "number") return String(v);
  if (typeof v === "object") {
    if (typeof v.point === "string") return v.point;
    if (typeof v.text === "string") return v.text;
    if (typeof v.question === "string") return v.question;
    const strings = Object.values(v).filter((x) => typeof x === "string");
    if (strings.length) return strings.join(" — ");
    return "";
  }
  return String(v);
}

// Downscales an image client-side before sending it anywhere — keeps the
// upload small/fast and normalizes every format (png, webp, gif, etc.) to a
// single jpeg output, so we never have to juggle per-format media types.
function resizeImageForUpload(file, maxDim = 1600, quality = 0.92) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Couldn't read that image file"));
    reader.onload = () => {
      const img = new window.Image();
      img.onload = () => {
        try {
          let { width, height } = img;
          if (!width || !height) { reject(new Error("Couldn't determine that image's dimensions")); return; }
          if (width > maxDim || height > maxDim) {
            const scale = maxDim / Math.max(width, height);
            width = Math.round(width * scale);
            height = Math.round(height * scale);
          }
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = "#FFFFFF";
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL("image/jpeg", quality);
          resolve(dataUrl.split(",")[1]);
        } catch (e) {
          reject(new Error("Couldn't process that image"));
        }
      };
      img.onerror = () => reject(new Error("Couldn't decode that image — try re-saving it as a standard JPEG or PNG and uploading again"));
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

// Uses Claude's vision support to transcribe a photo of coaching notes,
// a whiteboard, a handout, or a screenshot into plain text.
async function extractImageText(file) {
  if (!ACTIVE_API_KEY) {
    throw new Error('No Anthropic API key set — add one under "API Key" (top right) to use AI features.');
  }
  const base64 = await resizeImageForUpload(file);
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": ACTIVE_API_KEY,
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true",
    },
    body: JSON.stringify({
      model: "claude-sonnet-5",
      max_tokens: 1500,
      messages: [{
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: "image/jpeg", data: base64 } },
          { type: "text", text: "This is a photo of career-coaching material — notes, a whiteboard, a handout, or a screenshot. Transcribe all readable text exactly as written, preserving structure like headings and bullet points. If there's a diagram or visual guidance beyond text, briefly describe it in plain words. Respond with only the transcription/description, no preamble or commentary." },
        ],
      }],
    }),
  });
  if (!res.ok) {
    throw new Error(await parseApiError(res));
  }
  const data = await res.json();
  const text = (data.content || []).map((b) => (b.type === "text" ? b.text : "")).filter(Boolean).join("\n");
  return sanitizeText(text.trim());
}

function capWords(text, max) {
  if (!text) return text;
  const words = text.trim().split(/\s+/);
  return words.length <= max ? text.trim() : words.slice(0, max).join(" ");
}

function validTailoringPayload(t) {
  return !!(
    t &&
    typeof t.headline === "string" && t.headline.trim() &&
    typeof t.executiveSummary === "string" && t.executiveSummary.trim() &&
    Array.isArray(t.coreStrengths) && t.coreStrengths.length >= 9 &&
    t.technicalSkills && typeof t.technicalSkills === "object"
  );
}

// Shared display block for a tailoring result — used in the tracker's add/edit
// modal, the job card detail view, and the standalone Resume Coach tab.
function TailoringResult({ tailoring }) {
  const [copied, setCopied] = useState(false);
  if (!tailoring) return null;
  const t = tailoring;
  const scoreColor = t.matchScore >= 70 ? C.green : t.matchScore >= 40 ? C.amber : C.rust;
  const skills = t.technicalSkills?.skills || [];
  const certs = t.technicalSkills?.certifications || [];
  const headline = capWords(t.headline, 5);

  const copyAll = () => {
    const text = [
      headline || "",
      "",
      t.executiveSummary || "",
      "",
      "Core Strengths:",
      ...(t.coreStrengths || []).map((s) => "- " + s),
      "",
      skills.length ? `Technical Skills: ${skills.join(", ")}` : "",
      certs.length ? `Certifications: ${certs.join(", ")}` : "",
    ].join("\n").trim();
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const sectionLabel = { fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em", color: C.faint, marginBottom: 4, fontWeight: 700 };

  return (
    <div style={{ background: C.grayTint, borderRadius: 8, padding: 14 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 12, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ width: 40, height: 40, borderRadius: "50%", border: `3px solid ${scoreColor}`, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "'IBM Plex Mono', monospace", fontSize: 13, color: C.ink, flexShrink: 0 }}>
            {t.matchScore}
          </div>
          <span style={{ fontSize: 13.5, color: C.ink, fontWeight: 600 }}>Resume match for this role</span>
        </div>
        <button onClick={copyAll} style={{ background: "none", border: "none", color: C.primary, fontSize: 12.5, fontWeight: 600, cursor: "pointer", display: "flex", alignItems: "center", gap: 5, padding: 0, fontFamily: "Inter, sans-serif" }}>
          {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? "Copied" : "Copy tailored section"}
        </button>
      </div>

      {headline && (
        <div style={{ marginBottom: 10 }}>
          <div style={sectionLabel}>Headline</div>
          <div style={{ fontSize: 14.5, fontWeight: 700, color: C.ink }}>{headline}</div>
        </div>
      )}

      {t.executiveSummary && (
        <div style={{ marginBottom: 12 }}>
          <div style={sectionLabel}>Executive summary</div>
          <p style={{ margin: 0, fontSize: 13.5, color: C.ink, lineHeight: 1.55 }}>{t.executiveSummary}</p>
        </div>
      )}

      {(t.coreStrengths || []).length > 0 && (
        <div style={{ marginBottom: 12 }}>
          <div style={sectionLabel}>{t.coreStrengths.length} core strengths</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px 14px" }} className="cd-grid-2">
            {t.coreStrengths.map((s, i) => (
              <div key={i} style={{ fontSize: 13, color: C.ink, display: "flex", gap: 6, lineHeight: 1.5 }}>
                <span style={{ color: C.primary, fontWeight: 700 }}>·</span><span>{asText(s)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {(skills.length > 0 || certs.length > 0) && (
        <div style={{ marginBottom: (t.gaps || []).length ? 12 : 0 }}>
          <div style={sectionLabel}>Technical skills & certifications</div>
          {skills.length > 0 && <p style={{ margin: "0 0 4px", fontSize: 13, color: C.ink, lineHeight: 1.5 }}><strong>Skills:</strong> {skills.map(asText).join(", ")}</p>}
          {certs.length > 0 && <p style={{ margin: 0, fontSize: 13, color: C.ink, lineHeight: 1.5 }}><strong>Certifications:</strong> {certs.map(asText).join(", ")}</p>}
        </div>
      )}

      {(t.gaps || []).length > 0 && (
        <div>
          <div style={sectionLabel}>Not currently covered by your resume</div>
          <ul style={{ margin: 0, paddingLeft: 18, color: C.muted, fontSize: 12.5, lineHeight: 1.6 }}>
            {t.gaps.map((g, i) => <li key={i}>{asText(g)}</li>)}
          </ul>
        </div>
      )}
    </div>
  );
}

function CoachContextChip({ count }) {
  if (!count) return null;
  return (
    <div style={{ display: "inline-flex", alignItems: "center", gap: 6, color: C.primary, background: C.primaryTint, borderRadius: 20, padding: "4px 11px", fontSize: 12, fontWeight: 600, fontFamily: "Inter, sans-serif", marginBottom: 12 }}>
      <GraduationCap size={13} /> Drawing on {count} coach resource{count === 1 ? "" : "s"}
    </div>
  );
}

/* ---------- persistence ---------- */
function usePersistedList(key) {
  const [items, setItems] = useState(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const persist = useCallback((next) => {
    setItems(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch (e) {
      console.error("Storage error", e);
    }
  }, [key]);
  return { items, setItems: persist, loaded: true };
}

function usePersistedJSON(key) {
  const [value, setValue] = useState(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const persist = useCallback((next) => {
    setValue(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch (e) {
      console.error("Storage error", e);
    }
  }, [key]);
  return { value, setValue: persist, loaded: true };
}

function usePersistedString(key) {
  const [value, setValue] = useState(() => {
    try {
      return localStorage.getItem(key) || "";
    } catch {
      return "";
    }
  });
  const persist = useCallback((next) => {
    setValue(next);
    try {
      localStorage.setItem(key, next);
    } catch (e) {
      console.error("Storage error", e);
    }
  }, [key]);
  return { value, setValue: persist, loaded: true };
}

/* ================= MY RESUME MODAL ================= */
/* ================= API KEY (BYOK) MODAL ================= */
function ApiKeyModal({ apiKey, setApiKey, onClose }) {
  const [draft, setDraft] = useState(apiKey);
  const [show, setShow] = useState(false);
  const [saved, setSaved] = useState(false);
  return (
    <Modal title="Anthropic API Key" onClose={onClose}>
      <p style={{ color: C.muted, fontSize: 13.5, margin: "0 0 14px", lineHeight: 1.55 }}>
        CareerDesk calls Claude directly from your browser using your own Anthropic API key. It's stored only in this browser's local storage, is never sent to any server of ours, and goes straight to Anthropic's API.
      </p>
      <Field label="API key">
        <div style={{ display: "flex", gap: 8 }}>
          <input
            type={show ? "text" : "password"}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="sk-ant-…"
            style={{ ...inputStyle, fontFamily: "'IBM Plex Mono', monospace" }}
          />
          <button onClick={() => setShow((s) => !s)} style={{ background: "none", border: `1px solid ${C.border}`, borderRadius: 6, padding: "0 14px", cursor: "pointer", color: C.muted, fontSize: 12.5, fontFamily: "Inter, sans-serif", fontWeight: 600, whiteSpace: "nowrap" }}>
            {show ? "Hide" : "Show"}
          </button>
        </div>
      </Field>
      <p style={{ margin: "10px 0 0", fontSize: 12.5 }}>
        <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noreferrer" style={{ color: C.primary, fontWeight: 600 }}>Get an API key from the Anthropic Console →</a>
      </p>
      <div style={{ marginTop: 16, display: "flex", gap: 10, alignItems: "center" }}>
        <PrimaryButton onClick={() => { setApiKey(draft.trim()); setSaved(true); setTimeout(() => setSaved(false), 1500); }}>Save key</PrimaryButton>
        {draft.trim() && <PrimaryButton type="outline" onClick={() => { setDraft(""); setApiKey(""); }}>Remove key</PrimaryButton>}
        {saved && <span style={{ color: C.green, fontSize: 13, fontWeight: 600, display: "flex", alignItems: "center", gap: 5 }}><Check size={14} /> Saved</span>}
      </div>
    </Modal>
  );
}

function ResumeModal({ resume, setResume, onClose }) {
  const [draft, setDraft] = useState(resume);
  const [saved, setSaved] = useState(false);
  return (
    <Modal title="My Resume" onClose={onClose}>
      <p style={{ color: C.muted, fontSize: 13.5, margin: "0 0 12px", lineHeight: 1.5 }}>
        Paste your resume once. Every job you add can use this to auto-tailor, without repasting it each time.
      </p>
      <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={14} placeholder="Paste your resume text here…" style={{ ...inputStyle, resize: "vertical" }} />
      <div style={{ marginTop: 14, display: "flex", gap: 10, alignItems: "center" }}>
        <PrimaryButton onClick={() => { setResume(sanitizeText(draft)); setSaved(true); setTimeout(() => setSaved(false), 1500); }}>Save resume</PrimaryButton>
        {saved && <span style={{ color: C.green, fontSize: 13, fontWeight: 600, display: "flex", alignItems: "center", gap: 5 }}><Check size={14} /> Saved</span>}
      </div>
    </Modal>
  );
}

/* ================= COACH RESOURCES ================= */
function CoachTab({ resources, setResources }) {
  const [pasteTitle, setPasteTitle] = useState("");
  const [pasteBody, setPasteBody] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const photoRef = useRef(null);

  const addResource = (name, text) => {
    if (!text || !text.trim()) return;
    setResources([{ id: uid(), name, text: sanitizeText(text.trim()), addedAt: new Date().toISOString() }, ...resources]);
  };

  const handleFiles = async (fileList) => {
    setErr("");
    setBusy(true);
    const problems = [];
    try {
      for (const file of Array.from(fileList)) {
        const ext = (file.name.split(".").pop() || "").toLowerCase();
        const isHeic = ext === "heic" || ext === "heif";
        const isImage = !isHeic && (["jpg", "jpeg", "png", "webp", "gif", "bmp"].includes(ext) || file.type.startsWith("image/"));
        try {
          if (ext === "docx") {
            const arrayBuffer = await file.arrayBuffer();
            const result = await mammoth.extractRawText({ arrayBuffer });
            if (result.value.trim()) addResource(file.name, result.value);
            else problems.push(`"${file.name}" had no extractable text.`);
          } else if (ext === "txt" || ext === "md") {
            const text = await file.text();
            addResource(file.name, text);
          } else if (isImage) {
            const text = await extractImageText(file);
            if (text) addResource(file.name, text);
            else problems.push(`"${file.name}" — couldn't find any readable text in that photo.`);
          } else if (isHeic) {
            problems.push(`"${file.name}" is a HEIC photo — most phones can "Save as JPEG" when sharing or exporting it. Convert it and upload again.`);
          } else if (ext === "pdf") {
            problems.push(`"${file.name}" is a PDF — open it, copy the text, and paste it in below instead. Direct PDF reading isn't supported here.`);
          } else if (ext === "doc") {
            problems.push(`"${file.name}" is an old .doc file — re-save it as .docx, or paste the text below.`);
          } else {
            problems.push(`"${file.name}" isn't a supported format. Upload .docx, .txt, .md, or a photo, or paste the text below.`);
          }
        } catch (e) {
          problems.push(`Couldn't read "${file.name}" (${e.message}).`);
        }
      }
    } finally {
      setBusy(false);
      if (problems.length) setErr(problems.join(" "));
      if (fileRef.current) fileRef.current.value = "";
      if (photoRef.current) photoRef.current.value = "";
    }
  };

  const remove = (id) => setResources(resources.filter((r) => r.id !== id));
  const submitPaste = () => {
    if (!pasteBody.trim()) return;
    addResource(pasteTitle.trim() || "Untitled note", pasteBody);
    setPasteTitle("");
    setPasteBody("");
  };

  return (
    <div>
      <h1 style={{ fontFamily: "Inter, sans-serif", fontWeight: 800, fontSize: 26, color: C.ink, margin: "0 0 4px" }}>Coach Resources</h1>
      <p style={{ color: C.muted, fontSize: 13.5, margin: "0 0 18px" }}>
        Upload notes, frameworks, or checklists from your career coach — documents or photos. Everything here is automatically factored into your resume match scores, tailored edits, and interview prep.
      </p>

      <Panel>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <input ref={fileRef} type="file" multiple accept=".docx,.txt,.md,.doc,.pdf" style={{ display: "none" }} onChange={(e) => e.target.files.length && handleFiles(e.target.files)} />
          <input ref={photoRef} type="file" multiple accept="image/*" style={{ display: "none" }} onChange={(e) => e.target.files.length && handleFiles(e.target.files)} />
          <PrimaryButton icon={busy ? Loader2 : Upload} onClick={() => fileRef.current?.click()} disabled={busy}>
            {busy ? "Reading…" : "Upload files"}
          </PrimaryButton>
          <PrimaryButton type="outline" icon={busy ? Loader2 : ImageIcon} onClick={() => photoRef.current?.click()} disabled={busy}>
            {busy ? "Reading…" : "Add from Photos"}
          </PrimaryButton>
        </div>
        <p style={{ color: C.faint, fontSize: 12.5, margin: "10px 0 0" }}>Files: .docx, .txt, or .md. Photos: any snapshot of notes, a whiteboard, or a handout — text is read automatically. For PDFs, copy the text and paste it below.</p>
        {err && <ErrorNote>{err}</ErrorNote>}
      </Panel>

      <Panel>
        <Field label="Or paste text directly">
          <input value={pasteTitle} onChange={(e) => setPasteTitle(e.target.value)} placeholder="Title (e.g. “Coach’s resume checklist”)" style={{ ...inputStyle, marginBottom: 8 }} />
          <textarea value={pasteBody} onChange={(e) => setPasteBody(e.target.value)} rows={5} placeholder="Paste guidance, a framework, or notes from a coaching session…" style={{ ...inputStyle, resize: "vertical" }} />
        </Field>
        <div style={{ marginTop: 10 }}>
          <PrimaryButton onClick={submitPaste} disabled={!pasteBody.trim()}>Add note</PrimaryButton>
        </div>
      </Panel>

      {resources.length === 0 ? (
        <div style={{ color: C.faint, fontSize: 13.5, padding: "20px 0", fontStyle: "italic" }}>
          Nothing added yet — suggestions will use general ATS best practice only until you add something here.
        </div>
      ) : (
        resources.map((r) => (
          <Panel key={r.id}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
              <div style={{ minWidth: 0, flex: 1 }}>
                <h3 style={{ fontFamily: "Inter, sans-serif", fontWeight: 700, fontSize: 15, color: C.ink, margin: 0 }}>{r.name}</h3>
                <p style={{ color: C.muted, fontSize: 12.5, margin: "6px 0 0", lineHeight: 1.5 }}>
                  {r.text.slice(0, 200)}{r.text.length > 200 ? "…" : ""}
                </p>
              </div>
              <button onClick={() => remove(r.id)} style={{ background: "none", border: "none", color: C.faint, cursor: "pointer", padding: 4, flexShrink: 0 }}><Trash2 size={15} /></button>
            </div>
          </Panel>
        ))
      )}
    </div>
  );
}

/* ================= ADD / EDIT APPLICATION MODAL ================= */
function AddJobModal({ initial, resume, coachResources, onSave, onClose }) {
  const empty = {
    id: uid(), title: "", company: "", location: "", salary: "", jobType: "",
    status: "saved", url: "", dateApplied: "", notes: "", description: "",
    rawPosting: "", tailoring: null, dateAdded: new Date().toISOString(),
  };
  const [f, setF] = useState(initial || empty);
  const [pasteText, setPasteText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const hasResume = !!(resume && resume.trim());

  const validTailoring = (parsed) => parsed && validTailoringPayload(parsed.tailoring);

  const autoFill = async () => {
    if (!pasteText.trim()) return;
    setBusy(true);
    setErr("");
    try {
      const coachContext = buildCoachContext(coachResources);
      const prompt = `Extract structured fields from this job posting${hasResume ? ", and reframe the candidate's resume to match it" : ""}. Respond with ONLY a single valid JSON object — no markdown code fences, no preamble, no explanation, no text before or after the JSON. Use exactly these keys:
"title" (string), "company" (string), "location" (string, "" if unknown), "salary" (string, "" if unknown, include range if present), "jobType" (string, e.g. "Full-time", "Contract", "Remote" — "" if unknown), "description" (plain-text summary of responsibilities and requirements, max 60 words)${hasResume ? `,
"tailoring": { ${TAILORING_SCHEMA} }

${GROUNDING_RULE}` : ""}.

JOB POSTING TEXT:
"""
${pasteText.slice(0, 6000)}
"""
${hasResume ? `\nCANDIDATE RESUME:\n"""\n${resume.slice(0, 6000)}\n"""` : ""}${coachContext}`;

      const parsed = hasResume
        ? await callClaudeWithTailoringRetry(prompt, validTailoring)
        : await callClaude(prompt, { json: true });

      if (hasResume && !validTailoring(parsed)) {
        setErr("Got the job details, but couldn't generate the full tailored profile this time — try Auto-fill again.");
      }

      setF({
        ...f,
        title: parsed.title || f.title,
        company: parsed.company || f.company,
        location: parsed.location || f.location,
        salary: parsed.salary || f.salary,
        jobType: parsed.jobType || f.jobType,
        description: parsed.description || f.description,
        rawPosting: pasteText,
        tailoring: parsed.tailoring || f.tailoring,
      });
    } catch (e) {
      console.error(e);
      setErr(`Couldn't parse that posting (${e.message}). You can fill the fields in below instead.`);
    } finally {
      setBusy(false);
    }
  };

  const submit = () => {
    if (!f.title.trim() && !f.company.trim()) return;
    onSave({ ...f, dateApplied: f.status === "applied" && !f.dateApplied ? new Date().toISOString().slice(0, 10) : f.dateApplied });
  };

  return (
    <Modal title={initial ? "Edit Application" : "Add Application"} onClose={onClose} width={640}>
      <div style={{ background: C.primaryTint, borderRadius: 8, padding: 16, marginBottom: 20 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 10 }}>
          <Sparkles size={15} color={C.primary} />
          <span style={{ color: C.primary, fontWeight: 700, fontSize: 14, fontFamily: "Inter, sans-serif" }}>
            Paste job posting text to auto-fill{hasResume ? " + get a tailored headline, summary, strengths & skills" : ""}
          </span>
        </div>
        <textarea
          value={pasteText}
          onChange={(e) => setPasteText(e.target.value)}
          rows={5}
          placeholder="Paste the full job posting text here (copy from the page)…"
          style={{ ...inputStyle, resize: "vertical" }}
        />
        {err && <ErrorNote>{err}</ErrorNote>}
        <div style={{ marginTop: 10 }}>
          <PrimaryButton onClick={autoFill} disabled={busy || !pasteText.trim()} icon={busy ? Loader2 : Sparkles}>
            {busy ? "Reading…" : "Auto-fill & tailor resume"}
          </PrimaryButton>
        </div>
        <p style={{ color: C.primary, fontSize: 12, margin: "10px 0 0", lineHeight: 1.5, opacity: 0.85 }}>
          {hasResume ? `Uses the resume saved under "My Resume" (top right)${coachResources?.length ? ` and ${coachResources.length} coach resource${coachResources.length === 1 ? "" : "s"}` : ""} as the basis for tailoring — nothing is added that isn't already in your resume.` : `Add a resume under "My Resume" (top right) to also get a tailored headline, summary, core strengths, and skills section for this role.`}
        </p>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
        <Field label="Company"><input value={f.company} onChange={set("company")} style={inputStyle} /></Field>
        <Field label="Position"><input value={f.title} onChange={set("title")} style={inputStyle} /></Field>
        <Field label="Location"><input value={f.location} onChange={set("location")} style={inputStyle} /></Field>
        <Field label="Salary"><input value={f.salary} onChange={set("salary")} style={inputStyle} /></Field>
        <Field label="Job Type"><input value={f.jobType} onChange={set("jobType")} style={inputStyle} /></Field>
        <Field label="Status">
          <select value={f.status} onChange={set("status")} style={inputStyle}>
            {STATUS_ORDER.map((k) => <option key={k} value={k}>{STATUS[k].label}</option>)}
          </select>
        </Field>
        <Field label="Link (posting URL)"><input value={f.url} onChange={set("url")} style={inputStyle} /></Field>
        <Field label="Date Applied"><input type="date" value={f.dateApplied} onChange={set("dateApplied")} style={inputStyle} /></Field>
        <div style={{ gridColumn: "1 / -1" }}>
          <Field label="Notes"><textarea value={f.notes} onChange={set("notes")} rows={3} style={{ ...inputStyle, resize: "vertical" }} /></Field>
        </div>
      </div>

      {f.tailoring && (
        <div style={{ marginTop: 18 }}>
          <TailoringResult tailoring={f.tailoring} />
        </div>
      )}

      <div style={{ marginTop: 20, display: "flex", gap: 10 }}>
        <PrimaryButton onClick={submit}>Save application</PrimaryButton>
        <PrimaryButton type="outline" onClick={onClose}>Cancel</PrimaryButton>
      </div>
    </Modal>
  );
}

/* ================= JOB CARD ================= */
function JobCard({ job, onEdit, onDelete }) {
  const [open, setOpen] = useState(false);
  return (
    <Panel>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <h3 style={{ fontFamily: "Inter, sans-serif", fontWeight: 700, fontSize: 16.5, color: C.ink, margin: 0 }}>{job.title || "Untitled role"}</h3>
            <Pill status={job.status} table={STATUS} />
          </div>
          <div style={{ color: C.muted, fontSize: 13.5, marginTop: 5 }}>
            {job.company || "Unknown company"}{job.location ? ` · ${job.location}` : ""}{job.salary ? ` · ${job.salary}` : ""}
          </div>
        </div>
        <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
          {job.url && <a href={job.url} target="_blank" rel="noreferrer" style={{ color: C.faint, padding: 4 }}><ExternalLink size={16} /></a>}
          <button onClick={() => onEdit(job)} style={{ background: "none", border: "none", color: C.faint, cursor: "pointer", padding: 4 }}><Pencil size={15} /></button>
          <button onClick={() => onDelete(job.id)} style={{ background: "none", border: "none", color: C.faint, cursor: "pointer", padding: 4 }}><Trash2 size={15} /></button>
        </div>
      </div>

      {(job.description || job.notes || job.tailoring) && (
        <button onClick={() => setOpen((o) => !o)} style={{ marginTop: 10, background: "none", border: "none", color: C.primary, fontSize: 13, cursor: "pointer", display: "flex", alignItems: "center", gap: 4, padding: 0, fontFamily: "Inter, sans-serif", fontWeight: 600 }}>
          <ChevronDown size={14} style={{ transform: open ? "rotate(180deg)" : "none", transition: "transform 0.15s" }} />
          {job.tailoring ? "Resume tailoring" : "Details"}
        </button>
      )}

      {open && (
        <div style={{ marginTop: 10, borderTop: `1px solid ${C.border}`, paddingTop: 12 }}>
          {job.tailoring && (
            <div style={{ marginBottom: 10 }}>
              <TailoringResult tailoring={job.tailoring} />
            </div>
          )}
          {job.description && <p style={{ color: C.ink, fontSize: 13.5, lineHeight: 1.55, whiteSpace: "pre-wrap", margin: "0 0 8px" }}>{job.description}</p>}
          {job.notes && <p style={{ color: C.muted, fontSize: 13, lineHeight: 1.5, margin: 0, fontStyle: "italic" }}>{job.notes}</p>}
        </div>
      )}
    </Panel>
  );
}

function FilterBar({ value, onChange, table, order, counts, total }) {
  return (
    <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
      {["all", ...order].map((k) => (
        <button
          key={k}
          onClick={() => onChange(k)}
          style={{
            background: value === k ? C.primary : C.panel,
            color: value === k ? "#FFFFFF" : C.ink,
            border: `1px solid ${value === k ? C.primary : C.border}`,
            borderRadius: 20,
            padding: "6px 14px",
            fontSize: 13,
            cursor: "pointer",
            fontFamily: "Inter, sans-serif",
            fontWeight: 600,
          }}
        >
          {k === "all" ? `All: ${total}` : `${table[k].label}: ${counts[k] || 0}`}
        </button>
      ))}
    </div>
  );
}

/* ================= TRACKER TAB ================= */
function Tracker({ jobs, setJobs, resume, coachResources, onOpenResume }) {
  const [filter, setFilter] = useState("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);

  const save = (job) => {
    const exists = jobs.some((j) => j.id === job.id);
    setJobs(exists ? jobs.map((j) => (j.id === job.id ? job : j)) : [job, ...jobs]);
    setModalOpen(false);
    setEditing(null);
  };
  const remove = (id) => setJobs(jobs.filter((j) => j.id !== id));
  const counts = STATUS_ORDER.reduce((acc, k) => ({ ...acc, [k]: jobs.filter((j) => j.status === k).length }), {});
  const visible = filter === "all" ? jobs : jobs.filter((j) => j.status === filter);

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 18, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontFamily: "Inter, sans-serif", fontWeight: 800, fontSize: 26, color: C.ink, margin: 0 }}>Application Tracker</h1>
          <p style={{ color: C.muted, fontSize: 13.5, margin: "4px 0 0" }}>Paste a job posting to auto-fill details and get a tailored headline, summary, strengths & skills</p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <PrimaryButton type="outline" onClick={onOpenResume} icon={FileText}>My Resume</PrimaryButton>
          <PrimaryButton onClick={() => setModalOpen(true)} icon={Plus}>Add Job</PrimaryButton>
        </div>
      </div>

      <FilterBar value={filter} onChange={setFilter} table={STATUS} order={STATUS_ORDER} counts={counts} total={jobs.length} />

      {visible.length === 0 ? (
        <div style={{ color: C.faint, fontSize: 13.5, padding: "20px 0", fontStyle: "italic" }}>
          {jobs.length === 0 ? "Nothing tracked yet — add your first application." : "No roles in this stage."}
        </div>
      ) : (
        visible.map((job) => <JobCard key={job.id} job={job} onEdit={(j) => setEditing(j)} onDelete={remove} />)
      )}

      {(modalOpen || editing) && (
        <AddJobModal initial={editing} resume={resume} coachResources={coachResources} onSave={save} onClose={() => { setModalOpen(false); setEditing(null); }} />
      )}
    </div>
  );
}

/* ================= INFORMATIONAL INTERVIEWS ================= */
const emptyContact = () => ({
  id: uid(), name: "", company: "", companyLink: "", role: "", status: "not_yet",
  dateContacted: "", dateScheduled: "", howConnected: "", contactInfo: "",
  keyTopics: "", notes: "", followUpActions: "", thankYouSent: "N/A", nextSteps: "",
  createdAt: new Date().toISOString(),
});

function ContactModal({ initial, onSave, onClose }) {
  const [f, setF] = useState(initial || emptyContact());
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const [qBusy, setQBusy] = useState(false);
  const [questions, setQuestions] = useState([]);
  const [checked, setChecked] = useState({});

  const genQuestions = async () => {
    setQBusy(true);
    try {
      const prompt = `Draft 6 sharp, specific informational-interview questions for a conversation with someone who works as "${f.role || "a professional"}" at "${f.company || "a company"}". ${f.keyTopics ? `The person wants to cover: ${f.keyTopics}.` : ""} Return ONLY a JSON array of 6 short question strings, no markdown fences, no preamble.`;
      setQuestions(await callClaude(prompt, { json: true }));
      setChecked({});
    } catch (e) {
      console.error(e);
    } finally {
      setQBusy(false);
    }
  };
  const addSelected = () => {
    const chosen = questions.filter((_, i) => checked[i]);
    if (chosen.length === 0) return;
    setF({ ...f, keyTopics: (f.keyTopics ? f.keyTopics + "\n" : "") + chosen.map((q) => "- " + q).join("\n") });
    setQuestions([]);
  };

  const [tyBusy, setTyBusy] = useState(false);
  const [thankYou, setThankYou] = useState("");
  const [copied, setCopied] = useState(false);
  const genThankYou = async () => {
    setTyBusy(true);
    try {
      const prompt = `Write a short, warm, specific thank-you note (under 120 words) after an informational interview with ${f.name || "a contact"}, who is a ${f.role || "professional"} at ${f.company || "their company"}. Base it on these notes/takeaways: "${f.notes || "a helpful conversation about their career path"}". Plain text only, no subject line, sign off "[Your name]".`;
      setThankYou((await callClaude(prompt)).trim());
    } catch (e) {
      console.error(e);
    } finally {
      setTyBusy(false);
    }
  };

  return (
    <Modal title={initial ? "Edit Contact" : "New Contact"} onClose={onClose} width={640}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
        <Field label="Name"><input value={f.name} onChange={set("name")} style={inputStyle} /></Field>
        <Field label="Company"><input value={f.company} onChange={set("company")} style={inputStyle} /></Field>
        <Field label="Company / LinkedIn link"><input value={f.companyLink} onChange={set("companyLink")} style={inputStyle} /></Field>
        <Field label="Their role / title"><input value={f.role} onChange={set("role")} style={inputStyle} /></Field>
        <Field label="Status">
          <select value={f.status} onChange={set("status")} style={inputStyle}>
            {CSTATUS_ORDER.map((k) => <option key={k} value={k}>{CSTATUS[k].label}</option>)}
          </select>
        </Field>
        <Field label="How we connected"><input value={f.howConnected} onChange={set("howConnected")} style={inputStyle} /></Field>
        <Field label="Date contacted"><input type="date" value={f.dateContacted} onChange={set("dateContacted")} style={inputStyle} /></Field>
        <Field label="Date of scheduled meeting"><input type="date" value={f.dateScheduled} onChange={set("dateScheduled")} style={inputStyle} /></Field>
        <div style={{ gridColumn: "1 / -1" }}>
          <Field label="Contact info (email / LinkedIn)"><input value={f.contactInfo} onChange={set("contactInfo")} style={inputStyle} /></Field>
        </div>
      </div>

      <div style={{ marginTop: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 5 }}>
          <label style={labelStyle}>Key topics / questions to ask</label>
          <button onClick={genQuestions} disabled={qBusy} style={{ background: "none", border: "none", color: C.primary, fontSize: 12.5, cursor: qBusy ? "default" : "pointer", display: "flex", alignItems: "center", gap: 5, fontFamily: "Inter, sans-serif", fontWeight: 600 }}>
            {qBusy ? <Loader2 size={12} className="spin" /> : <Sparkles size={12} />} Suggest questions
          </button>
        </div>
        <textarea value={f.keyTopics} onChange={set("keyTopics")} rows={3} style={{ ...inputStyle, resize: "vertical" }} />
        {questions.length > 0 && (
          <div style={{ marginTop: 8, background: C.primaryTint, borderRadius: 8, padding: 10 }}>
            {questions.map((q, i) => (
              <label key={i} style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 13, color: C.ink, marginBottom: 6, fontFamily: "Inter, sans-serif" }}>
                <input type="checkbox" checked={!!checked[i]} onChange={(e) => setChecked({ ...checked, [i]: e.target.checked })} style={{ marginTop: 2 }} />
                {q}
              </label>
            ))}
            <button onClick={addSelected} style={{ background: "none", border: "none", color: C.primary, fontSize: 12.5, fontWeight: 600, cursor: "pointer", padding: 0, fontFamily: "Inter, sans-serif" }}>Add selected to notes</button>
          </div>
        )}
      </div>

      <div style={{ marginTop: 14 }}>
        <Field label="Notes / key takeaways"><textarea value={f.notes} onChange={set("notes")} rows={3} style={{ ...inputStyle, resize: "vertical" }} /></Field>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginTop: 14 }}>
        <Field label="Follow-up actions"><input value={f.followUpActions} onChange={set("followUpActions")} style={inputStyle} /></Field>
        <Field label="Next steps / reconnect date"><input value={f.nextSteps} onChange={set("nextSteps")} style={inputStyle} /></Field>
        <Field label="Thank-you note sent?">
          <select value={f.thankYouSent} onChange={set("thankYouSent")} style={inputStyle}>
            <option>No</option><option>Yes</option><option>N/A</option>
          </select>
        </Field>
        <div style={{ display: "flex", alignItems: "flex-end" }}>
          <button onClick={genThankYou} disabled={tyBusy} style={{ background: "none", border: `1px solid ${C.border}`, color: C.primary, borderRadius: 6, padding: "9px 10px", fontSize: 13, cursor: tyBusy ? "default" : "pointer", display: "flex", alignItems: "center", gap: 6, fontFamily: "Inter, sans-serif", fontWeight: 600, width: "100%", justifyContent: "center" }}>
            {tyBusy ? <Loader2 size={13} className="spin" /> : <MessageSquare size={13} />} Draft thank-you note
          </button>
        </div>
      </div>

      {thankYou && (
        <div style={{ marginTop: 10, background: C.grayTint, borderRadius: 8, padding: 12 }}>
          <p style={{ whiteSpace: "pre-wrap", fontSize: 13, color: C.ink, margin: "0 0 8px", lineHeight: 1.6 }}>{thankYou}</p>
          <button onClick={() => { navigator.clipboard.writeText(thankYou); setCopied(true); setTimeout(() => setCopied(false), 1500); }} style={{ background: "none", border: "none", color: C.primary, fontSize: 12.5, fontWeight: 600, cursor: "pointer", display: "flex", alignItems: "center", gap: 5, padding: 0, fontFamily: "Inter, sans-serif" }}>
            {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? "Copied" : "Copy to clipboard"}
          </button>
        </div>
      )}

      <div style={{ marginTop: 20, display: "flex", gap: 10 }}>
        <PrimaryButton onClick={() => onSave(f)}>Save contact</PrimaryButton>
        <PrimaryButton type="outline" onClick={onClose}>Cancel</PrimaryButton>
      </div>
    </Modal>
  );
}

function ContactCard({ c, onEdit, onDelete }) {
  return (
    <Panel>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <h3 style={{ fontFamily: "Inter, sans-serif", fontWeight: 700, fontSize: 16.5, color: C.ink, margin: 0 }}>{c.name || "Unnamed contact"}</h3>
            <Pill status={c.status} table={CSTATUS} />
          </div>
          <div style={{ color: C.muted, fontSize: 13.5, marginTop: 5 }}>{c.role || "Role unknown"}{c.company ? ` at ${c.company}` : ""}</div>
          {(c.dateScheduled || c.dateContacted) && <div style={{ color: C.faint, fontSize: 12, marginTop: 6, fontFamily: "'IBM Plex Mono', monospace" }}>{c.dateScheduled ? `Meeting ${fmtDate(c.dateScheduled)}` : `Contacted ${fmtDate(c.dateContacted)}`}</div>}
        </div>
        <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
          <button onClick={() => onEdit(c)} style={{ background: "none", border: "none", color: C.faint, cursor: "pointer", padding: 4 }}><Pencil size={15} /></button>
          <button onClick={() => onDelete(c.id)} style={{ background: "none", border: "none", color: C.faint, cursor: "pointer", padding: 4 }}><Trash2 size={15} /></button>
        </div>
      </div>
      {c.notes && <p style={{ color: C.ink, fontSize: 13, lineHeight: 1.55, margin: "10px 0 0", borderTop: `1px solid ${C.border}`, paddingTop: 10 }}>{c.notes}</p>}
      {c.nextSteps && <div style={{ fontSize: 12.5, color: C.primary, marginTop: 6, fontWeight: 600 }}>Next: {c.nextSteps}</div>}
    </Panel>
  );
}

function Interviews({ contacts, setContacts }) {
  const [filter, setFilter] = useState("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const save = (c) => {
    const exists = contacts.some((x) => x.id === c.id);
    setContacts(exists ? contacts.map((x) => (x.id === c.id ? c : x)) : [c, ...contacts]);
    setModalOpen(false);
    setEditing(null);
  };
  const remove = (id) => setContacts(contacts.filter((c) => c.id !== id));
  const counts = CSTATUS_ORDER.reduce((acc, k) => ({ ...acc, [k]: contacts.filter((c) => c.status === k).length }), {});
  const visible = filter === "all" ? contacts : contacts.filter((c) => c.status === filter);

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 18, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontFamily: "Inter, sans-serif", fontWeight: 800, fontSize: 26, color: C.ink, margin: 0 }}>Interview Ledger</h1>
          <p style={{ color: C.muted, fontSize: 13.5, margin: "4px 0 0" }}>Track outreach, conversations, and follow-through</p>
        </div>
        <PrimaryButton onClick={() => setModalOpen(true)} icon={Plus}>New Contact</PrimaryButton>
      </div>
      <FilterBar value={filter} onChange={setFilter} table={CSTATUS} order={CSTATUS_ORDER} counts={counts} total={contacts.length} />
      {visible.length === 0 ? (
        <div style={{ color: C.faint, fontSize: 13.5, padding: "20px 0", fontStyle: "italic" }}>
          {contacts.length === 0 ? "No contacts yet — add someone you'd like to learn from." : "No contacts in this stage."}
        </div>
      ) : (
        visible.map((c) => <ContactCard key={c.id} c={c} onEdit={(c) => setEditing(c)} onDelete={remove} />)
      )}
      {(modalOpen || editing) && <ContactModal initial={editing} onSave={save} onClose={() => { setModalOpen(false); setEditing(null); }} />}
    </div>
  );
}

/* ================= CALENDAR ================= */
function buildEvents(jobs, contacts, customEvents) {
  const events = [];
  jobs.forEach((j) => {
    if (j.dateApplied) {
      events.push({ id: "ja-" + j.id, date: j.dateApplied, type: "applied", title: `Applied — ${j.title || j.company || "role"}`, subtitle: j.company });
      if (j.status === "applied") events.push({ id: "jf-" + j.id, date: addDays(j.dateApplied, 7), type: "reminder", title: `Follow up on ${j.title || j.company || "application"}`, subtitle: "No word yet — a short check-in email is worth sending" });
    }
  });
  contacts.forEach((c) => {
    if (c.dateScheduled) {
      events.push({ id: "cs-" + c.id, date: c.dateScheduled, type: "interview", title: `Info interview — ${c.name || "contact"}`, subtitle: c.company });
      if (c.thankYouSent !== "Yes") events.push({ id: "ct-" + c.id, date: addDays(c.dateScheduled, 1), type: "reminder", title: `Send thank-you note to ${c.name || "your contact"}`, subtitle: "Best sent within 24–48 hours" });
    } else if (c.dateContacted && (c.status === "requested" || c.status === "not_yet")) {
      events.push({ id: "cr-" + c.id, date: addDays(c.dateContacted, 7), type: "reminder", title: `No reply from ${c.name || "contact"} yet — consider a nudge`, subtitle: c.company });
    }
  });
  customEvents.forEach((e) => events.push({ id: "cu-" + e.id, date: e.date, type: "custom", title: e.title, subtitle: e.notes }));
  return events.filter((e) => e.date).sort((a, b) => a.date.localeCompare(b.date));
}

function EventDot({ type }) {
  return <span style={{ width: 6, height: 6, borderRadius: "50%", background: EVENT_TYPE[type].color, display: "inline-block" }} />;
}
function AgendaItem({ ev }) {
  return (
    <div style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "9px 0", borderBottom: `1px solid ${C.border}` }}>
      <div style={{ marginTop: 5 }}><EventDot type={ev.type} /></div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13.5, color: C.ink, fontWeight: 500 }}>{ev.title}</div>
        {ev.subtitle && <div style={{ fontSize: 12, color: C.muted, marginTop: 1 }}>{ev.subtitle}</div>}
      </div>
      <div style={{ fontSize: 11.5, fontFamily: "'IBM Plex Mono', monospace", whiteSpace: "nowrap", color: C.faint }}>{fmtDate(ev.date)}</div>
    </div>
  );
}
function AddEventModal({ onSave, onClose }) {
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(toISODate(new Date()));
  const [notes, setNotes] = useState("");
  return (
    <Modal title="New Calendar Event" onClose={onClose}>
      <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 10 }}>
        <Field label="Title"><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Career fair, application deadline" style={inputStyle} /></Field>
        <Field label="Date"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={inputStyle} /></Field>
      </div>
      <div style={{ marginTop: 12 }}>
        <Field label="Notes"><textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} style={{ ...inputStyle, resize: "vertical" }} /></Field>
      </div>
      <div style={{ marginTop: 18, display: "flex", gap: 10 }}>
        <PrimaryButton onClick={() => title.trim() && onSave({ id: uid(), title, date, notes })}>Add to calendar</PrimaryButton>
        <PrimaryButton type="outline" onClick={onClose}>Cancel</PrimaryButton>
      </div>
    </Modal>
  );
}
function MonthGrid({ cursor, setCursor, events, selected, setSelected }) {
  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const first = new Date(year, month, 1);
  const startWeekday = first.getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const todayISO = toISODate(new Date());
  const cells = [];
  for (let i = 0; i < startWeekday; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  const eventsByDay = {};
  events.forEach((e) => {
    if (!e.date.startsWith(`${year}-${String(month + 1).padStart(2, "0")}`)) return;
    const day = parseInt(e.date.slice(8, 10), 10);
    (eventsByDay[day] = eventsByDay[day] || []).push(e);
  });
  return (
    <Panel>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
        <button onClick={() => setCursor(new Date(year, month - 1, 1))} style={{ background: "none", border: `1px solid ${C.border}`, borderRadius: 6, padding: 6, cursor: "pointer", color: C.ink }}><ChevronLeft size={15} /></button>
        <h3 style={{ fontFamily: "Inter, sans-serif", fontWeight: 700, fontSize: 16, color: C.ink, margin: 0 }}>{cursor.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</h3>
        <button onClick={() => setCursor(new Date(year, month + 1, 1))} style={{ background: "none", border: `1px solid ${C.border}`, borderRadius: 6, padding: 6, cursor: "pointer", color: C.ink }}><ChevronRight size={15} /></button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 2, marginBottom: 4 }}>
        {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => <div key={i} style={{ textAlign: "center", fontSize: 10.5, color: C.faint, fontFamily: "'IBM Plex Mono', monospace" }}>{d}</div>)}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 2 }}>
        {cells.map((d, i) => {
          if (d === null) return <div key={i} />;
          const iso = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
          const dayEvents = eventsByDay[d] || [];
          const isToday = iso === todayISO;
          const isSelected = iso === selected;
          return (
            <button key={i} onClick={() => setSelected(iso)} style={{ aspectRatio: "1", background: isSelected ? C.primary : isToday ? C.primaryTint : "transparent", border: `1px solid ${isSelected ? C.primary : C.border}`, borderRadius: 6, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", cursor: "pointer", padding: 2, gap: 2 }}>
              <span style={{ fontSize: 12, color: isSelected ? "#fff" : C.ink, fontFamily: "Inter, sans-serif" }}>{d}</span>
              <div style={{ display: "flex", gap: 2 }}>{dayEvents.slice(0, 3).map((e, idx) => <span key={idx} style={{ width: 4, height: 4, borderRadius: "50%", background: isSelected ? "#fff" : EVENT_TYPE[e.type].color }} />)}</div>
            </button>
          );
        })}
      </div>
    </Panel>
  );
}
function CalendarTab({ jobs, contacts, customEvents, setCustomEvents }) {
  const [cursor, setCursor] = useState(new Date());
  const [selected, setSelected] = useState(toISODate(new Date()));
  const [modalOpen, setModalOpen] = useState(false);
  const events = buildEvents(jobs, contacts, customEvents);
  const todayISO = toISODate(new Date());
  const selectedEvents = events.filter((e) => e.date === selected);
  const upcoming = events.filter((e) => e.date >= todayISO).slice(0, 8);

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 18, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontFamily: "Inter, sans-serif", fontWeight: 800, fontSize: 26, color: C.ink, margin: 0 }}>Calendar</h1>
          <p style={{ color: C.muted, fontSize: 13.5, margin: "4px 0 0" }}>Applications, interviews, and the follow-ups worth a nudge</p>
        </div>
        <PrimaryButton onClick={() => setModalOpen(true)} icon={CalendarPlus}>Add Event</PrimaryButton>
      </div>
      <MonthGrid cursor={cursor} setCursor={setCursor} events={events} selected={selected} setSelected={setSelected} />
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginBottom: 16, fontSize: 12.5, color: C.muted, fontFamily: "Inter, sans-serif" }}>
        {Object.entries(EVENT_TYPE).map(([k, v]) => <span key={k} style={{ display: "flex", alignItems: "center", gap: 5 }}><EventDot type={k} /> {v.label}</span>)}
      </div>
      <Panel>
        <h3 style={{ fontFamily: "Inter, sans-serif", fontWeight: 700, fontSize: 15, color: C.ink, margin: "0 0 6px" }}>{selected === todayISO ? "Today" : fmtDate(selected)}</h3>
        {selectedEvents.length === 0 ? <div style={{ color: C.faint, fontSize: 13, fontStyle: "italic" }}>Nothing on this day.</div> : selectedEvents.map((e) => <AgendaItem key={e.id} ev={e} />)}
      </Panel>
      <Panel>
        <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 6 }}>
          <Bell size={14} color={C.primary} />
          <h3 style={{ fontFamily: "Inter, sans-serif", fontWeight: 700, fontSize: 15, color: C.ink, margin: 0 }}>Coming up</h3>
        </div>
        {upcoming.length === 0 ? <div style={{ color: C.faint, fontSize: 13, fontStyle: "italic" }}>Nothing scheduled yet.</div> : upcoming.map((e) => <AgendaItem key={e.id} ev={e} />)}
      </Panel>
      {modalOpen && <AddEventModal onSave={(e) => { setCustomEvents([e, ...customEvents]); setModalOpen(false); }} onClose={() => setModalOpen(false)} />}
    </div>
  );
}

/* ================= SEARCH ================= */
const BOARDS = [
  { name: "LinkedIn", build: (q, loc) => `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(q)}&location=${encodeURIComponent(loc)}` },
  { name: "Indeed", build: (q, loc) => `https://www.indeed.com/jobs?q=${encodeURIComponent(q)}&l=${encodeURIComponent(loc)}` },
  { name: "Google Jobs", build: (q, loc) => `https://www.google.com/search?q=${encodeURIComponent(q + " jobs " + loc)}&ibp=htl;jobs` },
  { name: "Wellfound (startups)", build: (q) => `https://wellfound.com/jobs?q=${encodeURIComponent(q)}` },
  { name: "Glassdoor", build: (q, loc) => `https://www.glassdoor.com/Job/jobs.htm?sc.keyword=${encodeURIComponent(q)}&locT=C&locKeyword=${encodeURIComponent(loc)}` },
  { name: "RemoteOK (remote)", build: (q) => `https://remoteok.com/remote-${encodeURIComponent(q.replace(/\s+/g, "-"))}-jobs` },
];
function JobTitlesTab({ jobs, resume, coachResources }) {
  const { value: suggestions, setValue: setSuggestions, loaded } = usePersistedJSON("careerdesk:titleSuggestions");
  const [location, setLocation] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const hasResume = !!(resume && resume.trim());
  const stale = suggestions && suggestions.basisJobCount !== jobs.length;

  const validSuggestions = (p) =>
    !!(p &&
      Array.isArray(p.primaryTitles) && p.primaryTitles.length >= 5 && p.primaryTitles.every((t) => typeof t === "string" && t.trim()) &&
      Array.isArray(p.alternateTitles) && p.alternateTitles.length >= 5 && p.alternateTitles.every((t) => typeof t === "string" && t.trim()));

  const generate = async () => {
    if (!hasResume) return;
    setBusy(true);
    setErr("");
    try {
      const coachContext = buildCoachContext(coachResources);
      const trackedJobsList = jobs.length
        ? jobs.map((j) => `- ${j.title || "Untitled"} at ${j.company || "unknown company"} (status: ${STATUS[j.status]?.label || j.status})`).join("\n")
        : "None yet.";
      const prompt = `You are a career coach helping a candidate find the "hidden job market" by identifying which job titles to search for on job boards — since the same role is often posted under different titles at different companies.

${GROUNDING_RULE}

Base every suggestion strictly on the candidate's actual experience level and skills shown in the resume below. Treat the jobs they're already tracking as a signal of what they're targeting, and suggest complementary or adjacent titles worth searching too — but never suggest a seniority level or specialty the resume doesn't support.

Respond with ONLY a valid JSON object, no markdown fences, with these exact keys:
"primaryTitles" (array of EXACTLY 8 job titles that most directly match the candidate's real experience and skills — clear, concise, compelling, no filler),
"alternateTitles" (array of EXACTLY 8 alternate titles other companies use for essentially the same role the candidate is qualified for — the core value here is that searching only one title misses postings using a different name for the same job),
"stretchTitles" (array of up to 5 titles one reasonable step up or adjacent to the candidate's current level, grounded in real trajectory shown in the resume — no invented leaps),
"rationale" (ONE short sentence describing the overall search strategy for this candidate)

CANDIDATE RESUME:
"""
${resume.slice(0, 6000)}
"""

JOBS ALREADY BEING TRACKED (signal, not a constraint):
${trackedJobsList}${coachContext}`;

      const parsed = await callClaudeWithTailoringRetry(prompt, validSuggestions, { maxTokens: 1600 });
      if (!validSuggestions(parsed)) {
        setErr("Generated partial suggestions this time — try Refresh for a fuller list.");
      }
      setSuggestions({ ...parsed, basisJobCount: jobs.length, generatedAt: new Date().toISOString() });
    } catch (e) {
      console.error(e);
      setErr(`Couldn't generate title suggestions (${e.message}). Try again in a moment.`);
    } finally {
      setBusy(false);
    }
  };

  const sectionHeader = { fontFamily: "Inter, sans-serif", fontWeight: 700, fontSize: 15, color: C.ink, margin: "0 0 4px" };

  const TitleRow = ({ title }) => (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "9px 0", borderBottom: `1px solid ${C.border}`, flexWrap: "wrap" }}>
      <span style={{ fontSize: 13.5, color: C.ink, fontWeight: 500 }}>{asText(title)}</span>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {BOARDS.map((b) => (
          <a key={b.name} href={b.build(asText(title), location)} target="_blank" rel="noreferrer" style={{ fontSize: 11.5, color: C.primary, background: C.primaryTint, borderRadius: 14, padding: "4px 9px", textDecoration: "none", fontWeight: 600, fontFamily: "Inter, sans-serif" }}>
            {b.name}
          </a>
        ))}
      </div>
    </div>
  );

  return (
    <div>
      <h1 style={{ fontFamily: "Inter, sans-serif", fontWeight: 800, fontSize: 26, color: C.ink, margin: "0 0 4px" }}>Job Titles</h1>
      <p style={{ color: C.muted, fontSize: 13.5, margin: "0 0 10px" }}>Titles worth searching for, curated from your resume — refined as you track more applications</p>
      <CoachContextChip count={coachResources?.length} />

      <Panel>
        <Field label="Location (optional — applied to every search link below)">
          <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="e.g. Remote, Austin TX" style={inputStyle} />
        </Field>
        {!hasResume && <ErrorNote>Add your resume under "My Resume" in the Application Tracker tab first — suggestions are built directly from your real experience.</ErrorNote>}
        <div style={{ marginTop: 12 }}>
          <PrimaryButton onClick={generate} disabled={busy || !hasResume} icon={busy ? Loader2 : Sparkles}>
            {busy ? "Curating…" : suggestions ? "Refresh suggestions" : "Suggest titles to search"}
          </PrimaryButton>
        </div>
        {stale && !busy && <p style={{ color: C.amber, fontSize: 12.5, margin: "10px 0 0" }}>You've added applications since these were generated — refresh for updated suggestions.</p>}
        {err && <ErrorNote>{err}</ErrorNote>}
      </Panel>

      {suggestions && (
        <>
          {suggestions.rationale && <p style={{ color: C.muted, fontSize: 13, fontStyle: "italic", margin: "0 0 14px" }}>{asText(suggestions.rationale)}</p>}

          <Panel>
            <h3 style={sectionHeader}>Best matches for your resume</h3>
            <div>{(suggestions.primaryTitles || []).map((t, i) => <TitleRow key={i} title={t} />)}</div>
          </Panel>

          <Panel>
            <h3 style={sectionHeader}>Alternate titles for the same role</h3>
            <p style={{ color: C.muted, fontSize: 12.5, margin: "0 0 6px" }}>Companies often post the same job under a different title — search these too.</p>
            <div>{(suggestions.alternateTitles || []).map((t, i) => <TitleRow key={i} title={t} />)}</div>
          </Panel>

          {(suggestions.stretchTitles || []).length > 0 && (
            <Panel>
              <h3 style={sectionHeader}>Worth a stretch</h3>
              <div>{suggestions.stretchTitles.map((t, i) => <TitleRow key={i} title={t} />)}</div>
            </Panel>
          )}
        </>
      )}
    </div>
  );
}

/* ================= RESUME COACH (standalone tailoring, ATS engine) ================= */
function TailorTab({ jobs, resume, coachResources }) {
  const [resumeText, setResumeText] = useState(resume || "");
  const [jobText, setJobText] = useState("");
  const [selectedJobId, setSelectedJobId] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [err, setErr] = useState("");

  useEffect(() => setResumeText(resume || ""), [resume]);
  useEffect(() => {
    if (!selectedJobId) return;
    const j = jobs.find((x) => x.id === selectedJobId);
    if (j) setJobText(j.rawPosting || j.description || `${j.title} at ${j.company}`);
  }, [selectedJobId]); // eslint-disable-line

  const validResult = (parsed) => validTailoringPayload(parsed);

  const run = async () => {
    if (!resumeText.trim() || !jobText.trim()) return;
    setBusy(true); setErr(""); setResult(null);
    try {
      const coachContext = buildCoachContext(coachResources);
      const prompt = `You are a career coach reframing a resume to better match a job posting for ATS (Applicant Tracking System) compatibility.

${GROUNDING_RULE}

Respond with ONLY a valid JSON object, no markdown fences, with these exact keys: ${TAILORING_SCHEMA}

RESUME:
"""
${resumeText.slice(0, 6000)}
"""

JOB POSTING:
"""
${jobText.slice(0, 6000)}
"""${coachContext}`;
      const parsed = await callClaudeWithTailoringRetry(prompt, validResult);
      if (!validResult(parsed)) {
        setErr("Generated a score, but couldn't produce the full tailored profile this time — try again in a moment.");
      }
      setResult(parsed);
    } catch (e) {
      console.error(e);
      setErr(`Couldn't generate suggestions (${e.message}). Try again in a moment.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <h1 style={{ fontFamily: "Inter, sans-serif", fontWeight: 800, fontSize: 26, color: C.ink, margin: "0 0 4px" }}>Resume Coach</h1>
      <p style={{ color: C.muted, fontSize: 13.5, margin: "0 0 10px" }}>Get a tailored headline, executive summary, 9 core strengths, and a reordered skills section — built only from what's already in your resume</p>
      <CoachContextChip count={coachResources?.length} />
      <div className="cd-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 14 }}>
        <Field label="Your resume"><textarea value={resumeText} onChange={(e) => setResumeText(e.target.value)} rows={10} placeholder="Paste your resume text here…" style={{ ...inputStyle, resize: "vertical" }} /></Field>
        <div>
          <label style={labelStyle}>Job posting</label>
          {jobs.length > 0 && (
            <select value={selectedJobId} onChange={(e) => setSelectedJobId(e.target.value)} style={{ ...inputStyle, marginBottom: 6, fontSize: 13 }}>
              <option value="">— Pick from tracker, or paste below —</option>
              {jobs.map((j) => <option key={j.id} value={j.id}>{j.title || "Untitled"} · {j.company || "?"}</option>)}
            </select>
          )}
          <textarea value={jobText} onChange={(e) => setJobText(e.target.value)} rows={jobs.length > 0 ? 8 : 10} placeholder="Paste the job posting text here…" style={{ ...inputStyle, resize: "vertical" }} />
        </div>
      </div>
      {err && <ErrorNote>{err}</ErrorNote>}
      <div style={{ marginTop: 10 }}>
        <PrimaryButton onClick={run} disabled={busy || !resumeText.trim() || !jobText.trim()} icon={busy ? Loader2 : Sparkles}>{busy ? "Reading both…" : "Tailor my resume"}</PrimaryButton>
      </div>
      {result && (
        <div style={{ marginTop: 20 }}>
          <TailoringResult tailoring={result} />
        </div>
      )}
    </div>
  );
}

/* ================= INTERVIEW PREP ================= */
function InterviewPrepTab({ jobs, setJobs, resume, coachResources }) {
  const interviewJobs = jobs.filter((j) => j.status === "interview");
  const [selectedId, setSelectedId] = useState(interviewJobs[0]?.id || "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!interviewJobs.some((j) => j.id === selectedId)) {
      setSelectedId(interviewJobs[0]?.id || "");
    }
  }, [jobs]); // eslint-disable-line

  const job = jobs.find((j) => j.id === selectedId);
  const hasResume = !!(resume && resume.trim());
  const hasJD = !!(job && (job.rawPosting || job.description));
  const prep = job?.interviewPrep;

  const isStringArray = (arr, min) => Array.isArray(arr) && arr.length >= min && arr.every((x) => typeof x === "string" && x.trim());

  const validPrep = (p) =>
    !!(p &&
      isStringArray(p.behavioralQuestions, 5) &&
      isStringArray(p.roleSpecificQuestions, 5) &&
      Array.isArray(p.talkingPoints) && p.talkingPoints.length >= 5 &&
      p.talkingPoints.every((t) => t && typeof t.point === "string" && t.point.trim() && typeof t.resumeBasis === "string" && t.resumeBasis.trim()) &&
      isStringArray(p.questionsToAsk, 5));

  const generate = async () => {
    if (!job || !hasResume) return;
    setBusy(true);
    setErr("");
    try {
      const jdText = job.rawPosting || job.description || `${job.title || "the role"} at ${job.company || "the company"}`;
      const coachContext = buildCoachContext(coachResources);
      const prompt = `You are helping a candidate prepare for a job interview.

${GROUNDING_RULE}

Using the job posting and the candidate's resume below, generate interview preparation material that is clear, concise, and compelling — specific to this role, not generic. Respond with ONLY a valid JSON object, no markdown fences, with these exact keys:
"behavioralQuestions" (array of EXACTLY 5 likely behavioral interview questions for this specific role, grounded in the responsibilities and competencies named in the job posting),
"roleSpecificQuestions" (array of EXACTLY 5 likely role-specific or technical interview questions based on the actual requirements in the job posting),
"talkingPoints" (array of EXACTLY 5 objects, each with "point" (a short, compelling talking point framed around a priority in the job posting) and "resumeBasis" (the specific resume experience or accomplishment that supports it — must be literally present in the resume, never invented)),
"questionsToAsk" (array of EXACTLY 5 thoughtful, specific questions the candidate could ask the interviewer, grounded in details from the job posting rather than generic filler),
"addressingGaps" (array of up to 3 short, honest talking points for how to speak about areas where the resume doesn't fully match the job posting, framed around real transferable skills or experience already in the resume — never fabricated)

JOB POSTING:
"""
${jdText.slice(0, 6000)}
"""

CANDIDATE RESUME:
"""
${resume.slice(0, 6000)}
"""${coachContext}`;

      const parsed = await callClaudeWithTailoringRetry(prompt, validPrep, { maxTokens: 2800 });
      if (!validPrep(parsed)) {
        setErr("Generated partial prep material this time — try Regenerate for a fuller set.");
      }
      setJobs(jobs.map((j) => (j.id === job.id ? { ...j, interviewPrep: parsed } : j)));
    } catch (e) {
      console.error(e);
      setErr(`Couldn't generate interview prep (${e.message}). Try again in a moment.`);
    } finally {
      setBusy(false);
    }
  };

  const copyAll = () => {
    if (!prep) return;
    const text = [
      `INTERVIEW PREP — ${job.title || "Role"}${job.company ? ` at ${job.company}` : ""}`,
      "",
      "Behavioral Questions:",
      ...prep.behavioralQuestions.map((q) => "- " + q),
      "",
      "Role-Specific Questions:",
      ...prep.roleSpecificQuestions.map((q) => "- " + q),
      "",
      "Talking Points:",
      ...prep.talkingPoints.map((t) => `- ${asText(t?.point)} (${asText(t?.resumeBasis)})`),
      "",
      "Questions to Ask Them:",
      ...prep.questionsToAsk.map((q) => "- " + q),
      ...(prep.addressingGaps?.length ? ["", "If They Probe a Gap:", ...prep.addressingGaps.map((g) => "- " + g)] : []),
    ].join("\n");
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const sectionHeader = { fontFamily: "Inter, sans-serif", fontWeight: 700, fontSize: 15, color: C.ink, margin: "0 0 10px" };
  const olStyle = { margin: 0, paddingLeft: 18, color: C.ink, fontSize: 13.5, lineHeight: 1.7 };

  return (
    <div>
      <h1 style={{ fontFamily: "Inter, sans-serif", fontWeight: 800, fontSize: 26, color: C.ink, margin: "0 0 4px" }}>Interview Prep</h1>
      <p style={{ color: C.muted, fontSize: 13.5, margin: "0 0 10px" }}>Tailored questions, talking points, and things to ask — for jobs you've moved to the Interviewing stage</p>
      <CoachContextChip count={coachResources?.length} />

      {interviewJobs.length === 0 ? (
        <div style={{ color: C.faint, fontSize: 13.5, padding: "20px 0", fontStyle: "italic" }}>
          No applications marked "Interviewing" yet — update a job's status in the Application Tracker to see it here.
        </div>
      ) : (
        <>
          <Panel>
            <Field label="Which interview are you prepping for?">
              <select value={selectedId} onChange={(e) => setSelectedId(e.target.value)} style={inputStyle}>
                {interviewJobs.map((j) => <option key={j.id} value={j.id}>{j.title || "Untitled"} · {j.company || "?"}</option>)}
              </select>
            </Field>
            {!hasResume && <ErrorNote>Add your resume under "My Resume" in the Application Tracker tab first — prep material draws directly on your real experience.</ErrorNote>}
            {hasResume && !hasJD && <ErrorNote>This job doesn't have a saved posting or description yet — edit it in the tracker and paste the posting text in for richer, role-specific prep.</ErrorNote>}
            <div style={{ marginTop: 12 }}>
              <PrimaryButton onClick={generate} disabled={busy || !hasResume} icon={busy ? Loader2 : Sparkles}>
                {busy ? "Preparing…" : prep ? "Regenerate prep" : "Generate interview prep"}
              </PrimaryButton>
            </div>
            {err && <ErrorNote>{err}</ErrorNote>}
          </Panel>

          {prep && (
            <>
              <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 10 }}>
                <button onClick={copyAll} style={{ background: "none", border: `1px solid ${C.border}`, color: C.primary, borderRadius: 6, padding: "7px 12px", fontSize: 12.5, fontWeight: 600, cursor: "pointer", display: "flex", alignItems: "center", gap: 6, fontFamily: "Inter, sans-serif" }}>
                  {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? "Copied" : "Copy all prep"}
                </button>
              </div>

              <Panel>
                <h3 style={sectionHeader}>Behavioral questions</h3>
                <ol style={olStyle}>{prep.behavioralQuestions.map((q, i) => <li key={i} style={{ marginBottom: 5 }}>{asText(q)}</li>)}</ol>
              </Panel>

              <Panel>
                <h3 style={sectionHeader}>Role-specific questions</h3>
                <ol style={olStyle}>{prep.roleSpecificQuestions.map((q, i) => <li key={i} style={{ marginBottom: 5 }}>{asText(q)}</li>)}</ol>
              </Panel>

              <Panel>
                <h3 style={sectionHeader}>Talking points</h3>
                {prep.talkingPoints.map((t, i) => (
                  <div key={i} style={{ marginBottom: i === prep.talkingPoints.length - 1 ? 0 : 12 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 600, color: C.ink, lineHeight: 1.5 }}>{asText(t?.point)}</div>
                    <div style={{ fontSize: 12.5, color: C.muted, fontStyle: "italic", marginTop: 2 }}>{asText(t?.resumeBasis)}</div>
                  </div>
                ))}
              </Panel>

              <Panel>
                <h3 style={sectionHeader}>Questions to ask them</h3>
                <ol style={olStyle}>{prep.questionsToAsk.map((q, i) => <li key={i} style={{ marginBottom: 5 }}>{asText(q)}</li>)}</ol>
              </Panel>

              {(prep.addressingGaps || []).length > 0 && (
                <Panel>
                  <h3 style={sectionHeader}>If they probe a gap</h3>
                  <ul style={{ margin: 0, paddingLeft: 18, color: C.muted, fontSize: 13, lineHeight: 1.7 }}>
                    {prep.addressingGaps.map((g, i) => <li key={i}>{asText(g)}</li>)}
                  </ul>
                </Panel>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

/* ================= APP ================= */
export default function App() {
  useFonts();
  const { items: jobs, setItems: setJobs, loaded: jobsLoaded } = usePersistedList("careerdesk:jobs");
  const { items: contacts, setItems: setContacts, loaded: contactsLoaded } = usePersistedList("careerdesk:contacts");
  const { items: customEvents, setItems: setCustomEvents, loaded: eventsLoaded } = usePersistedList("careerdesk:events");
  const { items: coachResources, setItems: setCoachResources, loaded: coachLoaded } = usePersistedList("careerdesk:coachResources");
  const { value: resume, setValue: setResume, loaded: resumeLoaded } = usePersistedString("careerdesk:resume");
  const { value: apiKey, setValue: setApiKey, loaded: apiKeyLoaded } = usePersistedString("careerdesk:apiKey");
  const [tab, setTab] = useState("tracker");
  const [resumeModalOpen, setResumeModalOpen] = useState(false);
  const [apiKeyModalOpen, setApiKeyModalOpen] = useState(false);

  useEffect(() => { setActiveApiKey(apiKey); }, [apiKey]);

  const tabs = [
    { id: "tracker", label: "Applications", icon: Briefcase },
    { id: "interviews", label: "Interview Ledger", icon: Users },
    { id: "calendar", label: "Calendar", icon: CalendarIcon },
    { id: "titles", label: "Job Titles", icon: Search },
    { id: "coach", label: "Coach Resources", icon: GraduationCap },
    { id: "tailor", label: "Resume Coach", icon: FileEdit },
    { id: "prep", label: "Interview Prep", icon: ClipboardList },
  ];
  const allLoaded = jobsLoaded && contactsLoaded && eventsLoaded && resumeLoaded && coachLoaded;

  return (
    <div style={{ minHeight: "100vh", background: C.page, fontFamily: "Inter, sans-serif" }}>
      <style>{`
        .spin { animation: spin 0.9s linear infinite; }
        @keyframes spin { to { transform: rotate(360deg); } }
        ::selection { background: ${C.primary}; color: #fff; }
        input, textarea, select { outline: none; }
        input:focus, textarea:focus, select:focus { border-color: ${C.primary} !important; box-shadow: 0 0 0 3px ${C.primaryTint}; }
        @media (max-width: 640px) { .cd-grid-2 { grid-template-columns: 1fr !important; } }
      `}</style>

      <header style={{ borderBottom: `1px solid ${C.border}`, padding: "18px 24px", background: C.panel }}>
        <div style={{ maxWidth: 960, margin: "0 auto", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ fontFamily: "Inter, sans-serif", fontWeight: 800, fontSize: 18, color: C.ink }}>CareerDesk</span>
          <PrimaryButton type="outline" icon={Key} onClick={() => setApiKeyModalOpen(true)}>
            {apiKey ? "API Key" : "Add API Key"}
          </PrimaryButton>
        </div>
      </header>

      <nav style={{ borderBottom: `1px solid ${C.border}`, padding: "0 24px", background: C.panel }}>
        <div style={{ maxWidth: 960, margin: "0 auto", display: "flex", gap: 4, flexWrap: "wrap" }}>
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button key={t.id} onClick={() => setTab(t.id)} style={{ background: "none", border: "none", borderBottom: active ? `2px solid ${C.primary}` : "2px solid transparent", color: active ? C.ink : C.muted, padding: "12px 14px", fontSize: 14, cursor: "pointer", display: "flex", alignItems: "center", gap: 7, fontFamily: "Inter, sans-serif", fontWeight: active ? 700 : 500, marginBottom: -1 }}>
                <Icon size={15} />{t.label}
              </button>
            );
          })}
        </div>
      </nav>

      <main style={{ maxWidth: 960, margin: "0 auto", padding: "24px" }}>
        {!apiKey && (
          <div style={{ background: C.amberTint, border: `1px solid ${C.amber}33`, borderRadius: 8, padding: "10px 14px", marginBottom: 16, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
            <span style={{ fontSize: 13, color: C.ink }}>Add your Anthropic API key to enable auto-fill, tailoring, interview prep, and photo/coach uploads.</span>
            <PrimaryButton onClick={() => setApiKeyModalOpen(true)}>Add API Key</PrimaryButton>
          </div>
        )}
        {!allLoaded ? (
          <div style={{ color: C.faint, padding: "40px 0", textAlign: "center" }}><Loader2 className="spin" size={20} /></div>
        ) : tab === "tracker" ? (
          <Tracker jobs={jobs} setJobs={setJobs} resume={resume} coachResources={coachResources} onOpenResume={() => setResumeModalOpen(true)} />
        ) : tab === "interviews" ? (
          <Interviews contacts={contacts} setContacts={setContacts} />
        ) : tab === "calendar" ? (
          <CalendarTab jobs={jobs} contacts={contacts} customEvents={customEvents} setCustomEvents={setCustomEvents} />
        ) : tab === "titles" ? (
          <JobTitlesTab jobs={jobs} resume={resume} coachResources={coachResources} />
        ) : tab === "coach" ? (
          <CoachTab resources={coachResources} setResources={setCoachResources} />
        ) : tab === "tailor" ? (
          <TailorTab jobs={jobs} resume={resume} coachResources={coachResources} />
        ) : (
          <InterviewPrepTab jobs={jobs} setJobs={setJobs} resume={resume} coachResources={coachResources} />
        )}
      </main>

      {resumeModalOpen && <ResumeModal resume={resume} setResume={setResume} onClose={() => setResumeModalOpen(false)} />}
      {apiKeyModalOpen && <ApiKeyModal apiKey={apiKey} setApiKey={setApiKey} onClose={() => setApiKeyModalOpen(false)} />}
    </div>
  );
}
