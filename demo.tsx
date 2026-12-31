import { ProductBoundary } from "./src/index";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "./src/styles.css";
import "./demo.css";
const brandMark = new URL("./src/shiye.svg", import.meta.url).href;
import { summarizeNote, searchNotes, readTask, outlineMarkdown, mergeChecklist } from "./demo-summary";
type Note = {
  id: string;
  title: string;
  kind: string;
  notes: string;
  at: string;
  versions: Array<{ notes: string; at: string }>;
};
// Keep the original keys so notes and preferences survive the move on the same Pages origin.
const key = "ordarc.notes.v1";
// One note may contain 11 × 20,000 UTF-16 units, plus its summary and JSON escapes.
const maxImportBytes = 2 * 1024 * 1024;
const storageLimit = 5_000_000;
const noteLimit = 50;
// Three UTF-8 bytes per UTF-16 unit covers the largest valid local backup.
const maxBackupBytes = 3 * storageLimit;
// randomUUID exists only in secure contexts. An unpacked copy served from a LAN address
// still has getRandomValues, so a note can always be created.
function newId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
function copyTitle(title: string, items: Note[]) {
  const base = title.replace(/（副本(?: \d+)?）$/, "") || title;
  for (let i = 1; ; i++) {
    const suffix = i === 1 ? "（副本）" : "（副本 " + i + "）";
    const candidate = base.slice(0, 100 - suffix.length).replace(/[\uD800-\uDBFF]$/, "") + suffix;
    if (!items.some(item => item.title === candidate)) return candidate;
  }
}
// Appearance follows the system until the reader chooses; only that choice is stored.
type Theme = "light" | "dark";
const themeKey = "ordarc.theme";
function storedTheme(): Theme | null {
  try {
    const value = localStorage.getItem(themeKey);
    return value === "dark" || value === "light" ? value : null;
  } catch {
    return null;
  }
}
{
  const chosen = storedTheme();
  if (chosen) document.documentElement.dataset.theme = chosen;
}
function useTheme() {
  const [chosen, setChosen] = useState(storedTheme);
  const [systemDark, setSystemDark] = useState(() => window.matchMedia("(prefers-color-scheme: dark)").matches);
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const update = () => setSystemDark(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  const theme: Theme = chosen ?? (systemDark ? "dark" : "light");
  const toggle = () => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    try { localStorage.setItem(themeKey, next); } catch { /* the choice still applies to this visit */ }
    document.documentElement.dataset.theme = next;
    setChosen(next);
  };
  return { theme, toggle };
}
const blank = (): Note => ({
  id: newId(),
  title: "",
  kind: "研习",
  notes: "",
  at: new Date().toISOString(),
  versions: [],
});
function valid(v: unknown): v is Note {
  if (!v || typeof v !== "object") return false;
  const n = v as Note;
  return (
    typeof n.id === "string" &&
    n.id.length <= 64 &&
    typeof n.title === "string" &&
    n.title.length <= 100 &&
    ["研习", "问事", "命盘"].includes(n.kind) &&
    typeof n.notes === "string" &&
    n.notes.length <= 20000 &&
    typeof n.at === "string" &&
    Number.isFinite(Date.parse(n.at)) &&
    Array.isArray(n.versions) &&
    n.versions.length <= 10 &&
    n.versions.every(
      (r) =>
        r &&
        typeof r.notes === "string" &&
        r.notes.length <= 20000 &&
        typeof r.at === "string" &&
        Number.isFinite(Date.parse(r.at)),
    )
  );
}
function copyRecord(n: Note): Note {
  return {id:n.id, title:n.title, kind:n.kind, notes:n.notes,
    at:new Date(n.at).toISOString(),
    versions:n.versions.map(v=>({notes:v.notes, at:new Date(v.at).toISOString()}))};
}
function sameRecord(a: Note, b: Note): boolean {
  return a.title === b.title && a.kind === b.kind && a.notes === b.notes &&
    Date.parse(a.at) === Date.parse(b.at) && a.versions.length === b.versions.length &&
    a.versions.every((v, i) => v.notes === b.versions[i].notes && Date.parse(v.at) === Date.parse(b.versions[i].at));
}
function planRestore(incoming: Note[], existing: Note[]) {
  const ids = new Set(existing.map(note=>note.id)), titles = new Set(existing.map(note=>note.title));
  const add: Note[] = [];
  let skipped = 0, keepBoth = false;
  for (const record of incoming) {
    if (existing.some(note=>sameRecord(note, record))) { skipped++; continue; }
    if (ids.has(record.id) || titles.has(record.title)) keepBoth = true;
    add.push(record);
  }
  // Conflicting IDs will be replaced by 36-character UUIDs when written.
  const planned = add.map(note => ids.has(note.id) ? {...note, id: "0".repeat(36)} : note);
  const units = JSON.stringify({version:1, items:[...planned,...existing]}).length;
  return {add, skipped, keepBoth, units};
}
type Stored = { items: Note[]; raw: string | null; error: string };
function read(known?: Stored): Stored {
  try {
    const raw = localStorage.getItem(key);
    if (known && !known.error && raw === known.raw) return known;
    if (raw === null) return { items: [], raw, error: "" };
    if (raw.length > storageLimit) throw Error();
    const d = JSON.parse(raw);
    if (
      d.version !== 1 ||
      !Array.isArray(d.items) ||
      d.items.length > noteLimit ||
      !d.items.every(valid) ||
      new Set(d.items.map((n: Note) => n.id)).size !== d.items.length
    )
      throw Error();
    return { items: d.items, raw, error: "" };
  } catch {
    return {
      items: [], raw: null,
      error:
        "本机记录无法读取。原数据已保留，当前禁止覆盖保存。请先导出记录并检查本机存储。",
    };
  }
}
function download(content: string, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function changedRange(previous: string, current: string) {
  const oldChars = Array.from(previous), newChars = Array.from(current);
  const limit = Math.min(oldChars.length, newChars.length);
  let start = 0, tail = 0;
  while (start < limit && oldChars[start] === newChars[start]) start++;
  while (tail < limit - start && oldChars[oldChars.length-1-tail] === newChars[newChars.length-1-tail]) tail++;
  return { oldChars, newChars, start, tail };
}

function VersionComparison({ previous, current }: { previous: string; current: string }) {
  const [expanded, setExpanded] = useState(false);
  if (previous === current) return <p className="version-comparison">两份正文相同。</p>;
  const { oldChars, newChars, start, tail } = changedRange(previous, current);
  const canFold = start > 48 || tail > 48;
  const clipped = canFold && !expanded;
  const prefix = (clipped && start > 48 ? "… " : "") +
    oldChars.slice(clipped ? Math.max(0,start-48) : 0, start).join("");
  const suffix = oldChars.slice(oldChars.length-tail, clipped ? oldChars.length-tail+48 : undefined).join("") +
    (clipped && tail > 48 ? " …" : "");
  const removed = oldChars.length - start - tail;
  const inserted = newChars.length - start - tail;
  return <>
    <div className="change-summary">
      <span>第 {oldChars.slice(0,start).join("").split("\n").length} 行起</span>
      <span className="change-size" aria-label={'对照范围，旧版 '+removed+' 字，草稿 '+inserted+' 字'}>{removed} → {inserted} 字</span>
      {canFold && <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {expanded ? "聚焦改动" : "展开全文"}
      </button>}
    </div>
    <div className="version-comparison">
      <section><h4>旧版本</h4><pre>{prefix}<del>{oldChars.slice(start,oldChars.length-tail).join("")}</del>{suffix}</pre></section>
      <section><h4>当前草稿</h4><pre>{prefix}<ins>{newChars.slice(start,newChars.length-tail).join("")}</ins>{suffix}</pre></section>
    </div>
  </>;
}

// Keep list semantics, but lay out plain text in bounded blocks so one edit
// cannot invalidate the whole 20,000-character paragraph.
function SummaryLines({lines, list = false}: {lines: string[]; list?: boolean}) {
  const blocks = [];
  for (let start = 0; start < lines.length; start += 64) {
    const part = lines.slice(start, start + 64);
    blocks.push(list ? <SummaryList key={start} lines={part} /> :
      // Native inline chunks keep selection and print line breaks identical across browsers.
      <span key={start}>{start > 0 && "\n"}{part.join("\n")}</span>);
  }
  return blocks;
}
const SummaryList = React.memo(function SummaryList({lines}: {lines: string[]}) {
  return <>{lines.map((line, index) => <li key={index}><button className="entry-jump" type="button" title="定位到正文">{line}</button></li>)}</>;
}, (a, b) => a.lines.length === b.lines.length && a.lines.every((line, i) => line === b.lines[i]));

const sections = ["材料", "观察", "下一步"] as const;
// Keep one unfinished note per tab, separate from durable records and history.
const recoveryKey = key + ".tab-draft";
function readRecovery(): Note | null {
  try {
    const raw = sessionStorage.getItem(recoveryKey);
    if (!raw || raw.length > 130000) return null;
    const value = JSON.parse(raw);
    return valid(value) && !value.versions.length ? copyRecord(value) : null;
  } catch { return null; }
}
const nativeWindow = "__NATIVE_WORKSPACE__" in window;

function Demo() {
  const [command, setCommand] = useState<{offset:number; index:number} | null>(null);
  const reader = useRef<HTMLDialogElement>(null);
  const [writing, setWriting] = useState(false);
  const [deleted, setDeleted] = useState<{note: Note; index:number} | null>(null);
  React.useLayoutEffect(() => {
    if (deleted) document.getElementById("undo-delete")?.focus();
  }, [deleted]);
  const search = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLTextAreaElement>(null);
  const [compared, setCompared] = useState<Note["versions"][number] | null>(null);
  const [stored, setStored] = useState(() => read());
  const { items } = stored;
  const [draft, commitDraft] = useState<Note>(blank),
    [dirty, setDirty] = useState(false),
    [message, setMessage] = useState(stored.error),
    [query, setQuery] = useState(""),
    [compact, setCompact] = useState(false),
    [recordsExpanded, setRecordsExpanded] = useState(false),
    [inspectorExpanded, setInspectorExpanded] = useState(false);
  const [caseNote, setCaseNote] = useState<Note | null>(null);
  const canSave = dirty || draft === caseNote;
  const [pending, setPending] = useState(readRecovery);
  const recoveryPanel = useRef<HTMLDetailsElement>(null);
  function closeRecovery(refocus = false) {
    const panel = recoveryPanel.current;
    if (!panel?.open) return;
    panel.open = false;
    if (refocus) panel.querySelector('summary')?.focus({preventScroll:true});
  }
  const [undoRecovery, setUndoRecovery] = useState<{before: Note; recovered: Note} | null>(null);
  const [storageIssue, setStorageIssue] = useState(false);
  // The page can close between the storage write and React cleaning up the old pagehide listener.
  const savedDraft = useRef<Note | null>(null);
  function clearStoredDraft() {
    try {
      sessionStorage.removeItem(recoveryKey);
      setStorageIssue(false);
    } catch { setStorageIssue(true); }
  }
  const baseNote = pending && items.find(n => n.id === pending.id);
  useEffect(() => {
    if (pending) return; // Only an explicit choice may replace the pending copy.
    savedDraft.current = null;
    if (!dirty) { clearStoredDraft(); return; }
    const flush = () => {
      if (savedDraft.current === draft) return;
      try {
        sessionStorage.setItem(recoveryKey, JSON.stringify({...draft, versions: []}));
        setStorageIssue(false);
      } catch { setStorageIssue(true); }
    };
    const timer = window.setTimeout(flush, 220);
    window.addEventListener("pagehide", flush);
    return () => { clearTimeout(timer); window.removeEventListener("pagehide", flush); };
  }, [dirty, draft, pending]);
  const { theme, toggle: toggleTheme } = useTheme();
  useEffect(() => {
    const media = window.matchMedia("(max-width: 720px)");
    const update = () => setCompact(media.matches);
    update(); media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty && !savedDraft.current) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const importGeneration = useRef(0);
  const [importing, setImporting] = useState(false);
  const [backup, setBackup] = useState<Note[] | null>(null);
  const restorePlan = useMemo(()=>backup && planRestore(backup,items),[backup,items]);
  useEffect(() => {
    if (backup) document.getElementById("restore-title")?.focus();
  }, [backup]);
  const importPending = useRef<FileReader | null>(null);
  function stopReading() {
    importGeneration.current++;
    importPending.current?.abort();
    importPending.current = null;
  }
  useEffect(() => stopReading, []);
  function cancelImport() {
    stopReading();
    setImporting(false);
    setBackup(null);
    setMessage("");
    requestAnimationFrame(() => {
      const input = document.getElementById("record-import");
      const details = input?.closest("details");
      if (details) details.open = true;
      input?.focus();
    });
  }
  const [picked, setPicked] = useState(false);
  useEffect(() => {
    const syncSelection = () => {
      const field = body.current;
      if (field && document.activeElement === field)
        setPicked(field.selectionEnd > field.selectionStart);
    };
    document.addEventListener("selectionchange", syncSelection);
    return () => document.removeEventListener("selectionchange", syncSelection);
  }, []);
  const [relabel, setRelabel] = useState<{ text: string; start: number; end: number } | null>(null);
  function setDraft(next: Note) {
    checklistGeneration.current++;
    setChecklist(null);
    setUndoChecklist(null);
    setChecklistError("");
    setPicked(false);
    setRelabel(null);
    if (importPending.current) setMessage("导入已取消。");
    stopReading();
    setImporting(false);
    setCommand(null);
    setUndoRecovery(null);
    commitDraft(next);
  }
  const {summary, ranges} = useMemo(() => {
    const ranges: Record<string, [number, number][]> = {};
    const summary = summarizeNote(draft.notes, (section, start, end) => {
      if (section !== "paragraphs") (ranges[section] ??= []).push([start, end]);
    });
    return {summary, ranges};
  }, [draft.notes]);
  const tasks = useMemo(() => summary.nextSteps.map(readTask), [summary]);
  const finished = tasks.filter(task => task.done).length;
  const [pendingOnly, setPendingOnly] = useState(false);
  // Mount at most 32 task controls at a time, even for a pasted checklist.
  const [taskPage, setTaskPage] = useState(0);
  const pageSize = 32;
  const taskIndices = useMemo(() => tasks.flatMap((task, i) => pendingOnly && task.done ? [] : [i]), [tasks, pendingOnly]);
  const taskPages = Math.ceil(taskIndices.length / pageSize);
  const currentPage = Math.min(taskPage, Math.max(0,taskPages-1));
  useEffect(() => { setPendingOnly(false); setTaskPage(0); }, [draft.id]);
  const checklistFile = useRef<HTMLInputElement>(null);
  const checklistGeneration = useRef(0);
  const [checklist, setChecklist] = useState<ReturnType<typeof mergeChecklist> | null>(null);
  const [checklistError, setChecklistError] = useState("");
  const [undoChecklist, setUndoChecklist] = useState<string | null>(null);
  async function previewChecklist(file: File) {
    const generation = ++checklistGeneration.current;
    setChecklist(null);
    setChecklistError("");
    try {
      if (!/\.md$/i.test(file.name) || file.size > 256 * 1024)
        throw Error("请选择 256 KB 以内的待办 Markdown 文件。");
      const content = await file.text();
      if (generation === checklistGeneration.current)
        setChecklist(mergeChecklist(draft.title, draft.notes, content));
    } catch (error) {
      if (generation === checklistGeneration.current)
        setChecklistError(error instanceof Error ? error.message : "未能读取清单。");
    }
  }
  function toggleTask(index: number) {
    const [start, end] = ranges.nextSteps[index];
    const task = tasks[index];
    const original = draft.notes.slice(start, end);
    // Change only this line. Preserve an existing Markdown bullet and its spacing.
    const next = original === task.label ? "[x] " + original :
      original.replace(/\[[ xX]\]/, task.done ? "[ ]" : "[x]");
    const notes = draft.notes.slice(0, start) + next + draft.notes.slice(end);
    if (notes.length > 20000) {
      setMessage("剩余字数不足，请先删减正文再添加。");
      return;
    }
    edit({notes});
  }
  function visitSection(key: string, label: string, index?: number) {
    const field = body.current;
    if (!field) return;
    if (compact) setInspectorExpanded(false);
    const entries = ranges[key];
    if (!entries?.length) return appendSection(label);
    const next = index === undefined ? (entries.find(([start]) => start >= field.selectionEnd) ?? entries[0]!) : entries[index];
    if (!next) return;
    field.focus();
    field.setSelectionRange(...next);
    field.scrollIntoView({block: "nearest"});
  }
  const findInput = useRef<HTMLInputElement>(null);
  const [finding, setFinding] = useState(false);
  const [term, setTerm] = useState("");
  const [hitIndex, setHitIndex] = useState(0);
  // Literal matching keeps offsets aligned with the textarea, including emoji.
  const hits = useMemo(() => {
    const offsets: number[] = [];
    if (finding && term) {
      let start = draft.notes.indexOf(term);
      while (start >= 0) {
        offsets.push(start);
        start = draft.notes.indexOf(term, start + term.length);
      }
    }
    return offsets;
  }, [finding, term, draft.notes]);
  const currentHit = hits[hitIndex] === undefined ? 0 : hitIndex;
  const hitOffset = hits[currentHit];
  function openFind() {
    const field = body.current;
    if (field && field.selectionStart !== field.selectionEnd) {
      const text = field.value.slice(field.selectionStart, field.selectionEnd);
      if (text.length <= 120 && !text.includes("\n")) { setTerm(text); setHitIndex(0); }
    }
    setFinding(true);
    requestAnimationFrame(() => { findInput.current?.focus(); findInput.current?.select(); });
  }
  function closeFind() {
    setFinding(false);
    body.current?.focus();
  }
  function locate(step: number) {
    const field = body.current;
    if (!field || !hits.length) return;
    const index = (currentHit + step + hits.length) % hits.length;
    const start = hits[index]!;
    setHitIndex(index);
    field.focus();
    field.setSelectionRange(start, start + term.length);
    field.scrollIntoView({block: "nearest"});
  }
  useEffect(() => { setHitIndex(0); }, [draft.id, draft.notes]);
  const matches = useMemo(() => searchNotes(items, query), [items, query]);
  const canLeave = () =>
    !dirty || window.confirm("当前编辑尚未保存，放弃这些修改？");
  const edit = (patch: Partial<Note>) => {
    if (message === '已保存。' || message === '请填写标题和正文。' || message === '剩余字数不足，请先删减正文再添加。') setMessage('');
    setDraft({ ...draft, ...patch });
    setDirty(true);
  };
  function insertCommand(name: string) {
    if (!command || !body.current || draft.notes[command.offset] !== "/") return;
    const field = body.current;
    const label = name + "：";
    if (draft.notes.length - 1 + label.length > field.maxLength) {
      setCommand(null);
      setMessage("剩余字数不足，请先删减正文再添加。");
      return;
    }
    field.focus();
    field.setRangeText(label, command.offset, command.offset + 1, "end");
    edit({ notes: field.value });
  }
  function appendSection(name: string) {
    const line = draft.notes && !draft.notes.endsWith("\n") ? "\n" : "";
    const notes = draft.notes + line + name + "：";
    if (notes.length > 20000) {
      setMessage("剩余字数不足，请先删减正文再添加。");
      return;
    }
    edit({ notes });
    requestAnimationFrame(() => {
      body.current?.focus();
      body.current?.setSelectionRange(notes.length, notes.length);
    });
  }
  function highlight(start: number, end = start) {
    requestAnimationFrame(() => {
      body.current?.focus();
      body.current?.setSelectionRange(start, end);
    });
  }
  function classify(label: string) {
    const field = body.current;
    if (!field || field.selectionStart === field.selectionEnd ||
        (!picked && document.activeElement !== field)) return appendSection(label);
    const { value, selectionStart: start, selectionEnd: end } = field;
    const from = start === 0 ? 0 : value.lastIndexOf("\n", start - 1) + 1;
    const after = value.indexOf("\n", end - 1);
    const to = after === -1 ? value.length : after;
    const block = value.slice(from, to).split("\n").map(line => !line.trim() ? line :
      line.replace(/^(\s*)(?:(?:材料|资料来源|来源|问题|观察|结论|下一步|待办)\s*[:：]\s*)?/, "$1" + label + "：")).join("\n");
    const notes = value.slice(0, from) + block + value.slice(to);
    if (notes === value) return;
    if (notes.length > field.maxLength) { setMessage("剩余字数不足，请先删减正文再添加。"); return; }
    edit({notes});
    setRelabel({ text: value, start, end });
    highlight(from + block.length);
  }
  function loadExample() {
    if (!canLeave()) return;
    setDraft({ ...blank(), title: "一次阅读记录", notes: "材料：一篇关于时间安排的文章\n\n观察：上午适合处理需要连续思考的事。\n\n下一步：下周留出两段不安排会议的时间。" });
    setDirty(true);
    document.getElementById("note-title")?.focus();
  }
  useEffect(() => {
    // A direct example link may only fill a fresh editor, never a recovered draft.
    if (new URLSearchParams(location.search).get("case") === "outline" && !pending && !stored.error) {
      const example = { ...blank(), title: "把上午留给写作", notes: "材料：一周的写作记录，周二和周四各有一段完整的上午。\n\n观察：两篇初稿都写在这两天。\n观察：下午改稿容易，起头却很慢。\n\n下一步：周二九点前列完提纲。\n下一步：周四上午关掉消息提醒，写完第一稿。" };
      setCaseNote(example);
      setDraft(example);
      setInspectorExpanded(true);
    }
  }, []);
  const open = (n: Note, hit: RegExpExecArray | null) => {
    if (canLeave()) {
      setDraft(structuredClone(n));
      setDirty(false);
      setMessage("已打开本机记录。");
      setRecordsExpanded(false);
      setInspectorExpanded(false);
      requestAnimationFrame(() => {
        if (hit && body.current) {
          const start = n.notes.slice(0, hit.index).replace(/\r\n/g, "\n").length;
          body.current.focus();
          body.current.setSelectionRange(start, start + hit[0].length);
        } else document.getElementById("record-title")?.focus();
      });
    }
  };
  const writePending = useRef(false);
  const [saving, setSaving] = useState(false);
  // Serialize the read/check/write across tabs. Never queue a stale edit for later.
  function writeOnce(commit: () => void, savingRecord = false) {
    if (writePending.current) return;
    if (!navigator.locks) {
      commit(); // Older browsers still compare the saved snapshot in persist().
      return;
    }
    const ticket = importGeneration.current;
    writePending.current = true;
    if (savingRecord) setSaving(true);
    void navigator.locks.request(key, { ifAvailable: true }, lock => {
      if (ticket !== importGeneration.current) {
        setMessage("内容已变化，本次未写入。请核对后重试。");
      } else if (!lock) {
        setMessage("其他页面正在保存。当前编辑已保留，请稍后重试。");
      } else {
        commit();
      }
    }).catch(() => setMessage("无法写入本机，请先下载当前草稿。"))
      .finally(() => {
        writePending.current = false;
        if (savingRecord) setSaving(false);
      });
  }
  const persist = (next: Note[], baseline = stored) => {
    if (stored.error) throw Error(stored.error);
    const current = read(baseline);
    if (current.error) throw Error(current.error);
    if (current.items !== baseline.items && JSON.stringify(current.items) !== JSON.stringify(baseline.items))
      throw Error("记录已在其他页面更改。可另存为副本，或导出草稿后刷新。");
    const data = JSON.stringify({ version: 1, items: next });
    if (data.length > storageLimit)
      throw Error("记录存储已达上限，请先导出并整理旧版本。");
    localStorage.setItem(key, data);
    setStored({items:next,raw:data,error:""});
  };
  function undoDelete() {
    if (!deleted) return;
    try {
      if (items.length >= noteLimit || items.some(n => n.id === deleted.note.id))
        throw Error("记录已满或同一编号已恢复，请检查本机记录。");
      const next = items.slice();
      next.splice(deleted.index, 0, deleted.note);
      persist(next);
      setDeleted(null);
      setMessage("已恢复上次保存的版本，当前草稿未改动。");
      if (draft.title.trim()) body.current?.focus();
      else document.getElementById("note-title")?.focus();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "恢复失败，请重试。");
    }
  }
  function save(asCopy = false) {
    try {
      if (!draft.title.trim() || !draft.notes.trim()) {
        const field = draft.title.trim() ? body.current : document.getElementById("note-title");
        field?.focus();
        throw Error("请填写标题和正文。");
      }
      // An explicit copy can append to the latest snapshot without replacing a newer edit.
      const baseline = asCopy ? read(stored) : stored;
      if (baseline.error) throw Error(baseline.error);
      const current = baseline.items;
      const prev = current.find((n) => n.id === draft.id);
      if (current.length >= noteLimit && (asCopy || !prev))
        throw Error("已保存50条，请先导出并整理记录。");
      const versions =
        prev && prev.notes !== draft.notes
          ? [...prev.versions, { notes: prev.notes, at: prev.at }].slice(-10)
          : draft.versions;
      const n = {
        ...draft,
        id: asCopy ? newId() : draft.id,
        title: asCopy ? copyTitle(draft.title.trim(), current) : draft.title.trim(),
        at: new Date().toISOString(),
        versions: asCopy ? [] : versions,
      };
      if (asCopy && current.some(note => note.id === n.id)) throw Error("副本编号冲突，请重试。");
      persist([n, ...current.filter((x) => x.id !== n.id)], baseline);
      if (!pending) {
        savedDraft.current = draft;
        clearStoredDraft();
      }
      if (asCopy) {
        setQuery("");
        setCompared(null);
      }
      setDraft(n);
      setDirty(false);
      setMessage("已保存。");
    } catch (e) {
      setMessage(
        e instanceof Error ? e.message : "保存失败，可先导出当前草稿。",
      );
    }
  }
  useEffect(() => {
    const handleSave = (event: KeyboardEvent) => {
      if (reader.current?.open || event.isComposing || event.defaultPrevented) return;
      if (finding && event.key === "Escape") {
        event.preventDefault();
        closeFind();
        return;
      }
      if ((event.metaKey || event.ctrlKey) && !event.altKey) {
        if (event.key.toLowerCase() === "f" && !event.shiftKey && (nativeWindow || event.target === body.current)) {
          event.preventDefault();
          openFind();
          return;
        }
        if (finding && event.key.toLowerCase() === "g") {
          event.preventDefault();
          locate(event.shiftKey ? -1 : 1);
          return;
        }
      }
      if (event.key === "Escape" && writing && !event.isComposing && !event.defaultPrevented) setWriting(false);
      if (event.isComposing || event.altKey || event.shiftKey || !(event.metaKey || event.ctrlKey)) return;
      const key = event.key.toLowerCase();
      if (key === "s") {
        event.preventDefault();
        if (canSave && !event.repeat) writeOnce(save, true);
      } else if (key === "k") {
        event.preventDefault();
        setWriting(false);
        setRecordsExpanded(true);
        requestAnimationFrame(() => { search.current?.focus(); search.current?.select(); });
      }
    };
    window.addEventListener("keydown", handleSave);
    return () => window.removeEventListener("keydown", handleSave);
  });
  async function importNote(file?: File) {
    if (!file || importPending.current) return;
    const generation = ++importGeneration.current;
    const reader = new FileReader();
    importPending.current = reader;
    setImporting(true);
    setBackup(null);
    setMessage("正在读取文件…");
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      if (file.size > maxBackupBytes) throw Error("备份文件超过可读取的容量上限。");
      const bytes = await new Promise<ArrayBuffer>((resolve, reject) => {
        reader.onload = () => resolve(reader.result as ArrayBuffer);
        reader.onerror = () => reject(Error("无法读取文件，请检查文件后重试。"));
        reader.onabort = () => reject(Error("导入已取消。"));
        timer = setTimeout(() => {
          reject(Error("读取超时，请重选文件。"));
          reader.abort();
        }, 10000);
        reader.readAsArrayBuffer(file);
      });
      if (generation !== importGeneration.current) return;
      const d = JSON.parse(new TextDecoder("utf-8", {fatal:true}).decode(bytes));
      if (!d || d.version !== 1) throw Error("记录文件格式不正确。");
      if (Object.hasOwn(d, "items")) {
        const incoming = d.items;
        if (Object.hasOwn(d, "note") || !Array.isArray(incoming) || incoming.length > noteLimit ||
          !incoming.every((n: unknown) => valid(n) && n.id.length > 0) ||
          new Set(incoming.map((n: Note) => n.id)).size !== incoming.length) {
          throw Error("备份有重复或不完整的记录，请另选备份文件。");
        }
        setBackup(incoming.map(copyRecord));
        setMessage("");
        return;
      }
      if (file.size > maxImportBytes || !valid(d.note))
        throw Error("记录文件格式不正确。");
      if (canLeave()) {
        setDraft({...copyRecord(d.note), id:newId()});
        setDirty(true);
        setMessage("检查记录后保存。");
      } else { setMessage(""); }
    } catch (e) {
      if (generation === importGeneration.current)
        setMessage(e instanceof SyntaxError || e instanceof TypeError
          ? "打不开这个文件。请选择之前下载的记录或备份文件（.json）。"
          : e instanceof Error ? e.message : "导入失败，请重选文件。");
    } finally {
      clearTimeout(timer);
      if (generation === importGeneration.current) { importPending.current = null; setImporting(false); }
    }
  }
  function exportBackup(includeDraft = false) {
    if (dirty && !includeDraft && !window.confirm("只备份已保存记录，当前草稿将不在文件中。继续下载？取消后可选择一并备份草稿。")) return;
    const latest = read(stored);
    if (latest.error) { setMessage(latest.error); return; }
    let records = latest.items;
    const addDraft = includeDraft && !records.some(note => sameRecord(note, draft));
    if (addDraft) {
      if (records.length >= noteLimit) { setMessage("已有 50 条记录，请分别下载这篇记录和已保存的备份。"); return; }
      // The draft timestamp identifies its original revision. Export time must not change it.
      const copy = {...copyRecord(draft), id:newId()};
      while (records.some(record => record.id === copy.id)) copy.id = newId();
      records = [copy, ...records];
    }
    const json = JSON.stringify({version:1, items:records});
    if (json.length > storageLimit) { setMessage("合并后超过恢复容量，请分别下载这篇记录和已保存的备份。"); return; }
    download(json, "shiye-backup.json", "application/json");
    setMessage(addDraft ? "已请求下载。草稿在备份中作为独立副本，本机记录未改动。" : "已请求下载已保存的记录。");
  }
  function restoreBackup() {
    if (!restorePlan?.add.length) return;
    try {
      if (items.length + restorePlan.add.length > noteLimit) throw Error("最多保存 50 条。请先备份并整理现有记录。");
      const ids = new Set(items.map(note=>note.id));
      const reserved = new Set([...ids,...restorePlan.add.map(note=>note.id)]);
      const restored = restorePlan.add.map(note=>{
        if (!ids.has(note.id)) return note;
        let id = newId();
        while (reserved.has(id)) id = newId();
        reserved.add(id);
        return {...note,id};
      });
      persist([...restored,...items]);
      setBackup(null);
      setMessage(`已恢复 ${restored.length} 条记录。`);
      requestAnimationFrame(() => document.getElementById("note-status")?.focus());
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "恢复失败，请重试。");
    }
  }
  return (
    <>
      <a className="skip-link" href="#content">
        跳到主要内容
      </a>
      <div className="workspace-shell" data-writing={writing}>
          <aside id="records" className="notes-list app-sidebar" aria-label="本机记录">
            <a className="app-brand" href="#content"><img src={brandMark} width="32" height="32" alt="" /><strong>拾页 <small>Shiye Notes</small></strong></a>
            <p className="sidebar-label">记录</p>
            <div className="actions sidebar-actions">
              <button
                onClick={() => {
                  if (canLeave()) {
                    setDraft(blank());
                    setRecordsExpanded(false);
                    setInspectorExpanded(false);
                    setDirty(false);
                    setMessage("");
                    // The title field is already mounted. Delaying focus can interrupt typing in the body.
                    document.getElementById("note-title")?.focus();
                  }
                }}
              >
                新建记录
              </button>
            </div>
            <button className="records-toggle" type="button" hidden={!compact} aria-expanded={recordsExpanded} aria-controls="record-browser" onClick={() => setRecordsExpanded(!recordsExpanded)}>记录与搜索（{items.length}）</button>
            <div id="record-browser" className="record-browser" hidden={compact && !recordsExpanded}>
            <label>
              <span className="search-caption">搜索记录 <kbd>Ctrl / ⌘ K</kbd></span>
              <input ref={search} type="search" aria-label="搜索记录" aria-keyshortcuts="Control+k Meta+k"
                onKeyDown={e => {
                  if (e.nativeEvent.isComposing) return;
                  if (e.key === "Escape") { e.preventDefault(); setQuery(""); }
                  if (e.key === "ArrowDown" && matches.length && !e.shiftKey && !e.altKey && !e.metaKey && !e.ctrlKey) {
                    e.preventDefault();
                    results.current?.querySelector("button")?.focus();
                  }
                  if (e.key === "Enter" && matches[0]) {
                    e.preventDefault();
                    open(matches[0].note, matches[0].hit);
                  }
                }}
                value={query}
                maxLength={100}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="标题、栏目或正文"
              />
            </label>
            <p className="muted" role="status">
              {!query.trim() ? items.length + " / 50 条记录"
                : matches.length ? "找到 " + matches.length + " 条 · ↓ 选择，回车打开"
                : "没有匹配的记录，请换个词或清空搜索。"}
            </p>
            <div className="sidebar-records" ref={results}
              onKeyDown={e => {
                if (e.nativeEvent.isComposing || e.shiftKey || e.altKey || e.metaKey || e.ctrlKey) return;
                const row = e.target;
                if (!(row instanceof HTMLButtonElement)) return;
                if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                  e.preventDefault();
                  const next = e.key === "ArrowDown" ? row.nextElementSibling : row.previousElementSibling;
                  if (next instanceof HTMLButtonElement) next.focus();
                  else if (e.key === "ArrowUp") search.current?.focus();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  search.current?.focus();
                  search.current?.select();
                }
              }}>
            {matches.map(({note:n, hit}) => (
                <button
                  className={
                    "record-item" + (n.id === draft.id ? " selected" : "")
                  }
                  key={n.id}
                  onClick={() => open(n, hit)}
                >
                  <strong>{n.title}</strong>
                  {hit && <span className="excerpt">
                    {hit.index > 12 && "…"}{n.notes.slice(Math.max(0,hit.index-12),hit.index)}
                    <mark>{hit[0]}</mark>{n.notes.slice(hit.index+hit[0].length,hit.index+hit[0].length+20)}
                    {hit.index+hit[0].length+20 < n.notes.length && "…"}
                  </span>}
                  <small>
                    {n.kind} · {new Date(n.at).toLocaleDateString("zh-CN")}
                  </small>
                </button>
              ))}
            {!items.length && !query.trim() ? (
              <p className="muted">保存后，你的笔记会出现在这里。</p>
            ) : null}
            </div>
            </div>
            <div className="sidebar-bottom">
              <a href="#help">使用说明</a>
              <button className="sidebar-backup" type="button" onClick={()=>{
                const tools = document.querySelector<HTMLDetailsElement>(".file-tools");
                if (tools) { tools.open = true; tools.querySelector("summary")?.focus(); tools.scrollIntoView({block:"center"}); }
              }}>文件与备份 ↗</button>
              {!nativeWindow && <a href="https://github.com/Chumaniac/shiye-notes#下载" target="_blank" rel="noopener noreferrer">下载桌面版 ↗</a>}
            </div>
          </aside>
        <div className="workspace-main">
          <header className="workspace-bar">
            <div className="editor-heading">
              <h1 id="record-title" tabIndex={-1}>我的笔记</h1>
              <span role="status">{saving ? "正在保存…" : draft === caseNote ? "阅读示例" : dirty ? (undoRecovery ? "已恢复 · 未保存" : "尚未保存") : items.some((item) => item.id === draft.id) ? "已保存" : "新建"}</span>
            </div>
              <button
                className="primary save-note"
                aria-keyshortcuts="Control+s Meta+s"
                title="保存记录 (⌘ / Ctrl + S)"
                data-desktop-save="record"
                onClick={() => writeOnce(save, true)}
                aria-busy={saving}
                disabled={saving || !canSave || !!stored.error}
              >
                {saving ? "正在保存…" : "保存记录"}
              </button>
            <button className="writing-toggle" type="button" disabled={importing || !!backup} aria-pressed={writing} onClick={() => {
              setWriting(!writing);
              if (!writing) requestAnimationFrame(() => body.current?.focus());
            }}>
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                <path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>
              </svg>{writing ? "退出专注" : "专注写作"}
            </button>
            <button type="button" className="theme-toggle" aria-label={theme === "dark" ? "切换到浅色外观" : "切换到深色外观"} onClick={toggleTheme}>{theme === "dark"
            ? <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>
            : <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"/></svg>}</button></header>
          <main id="content" tabIndex={-1}>

          {storageIssue && <p role="alert">标签页暂存不可用，请保存记录或下载副本。</p>}
          {deleted && <div className="undo-bar">
            <span role="status" id="deleted-note">已删除「{deleted.note.title}」。刷新或再次删除前可恢复已保存版本。</span>
            <button id="undo-delete" aria-describedby="deleted-note" onClick={() => writeOnce(undoDelete)}>撤销删除</button>
          </div>}
          <div className="note-desk" onKeyDown={e => {
            if (e.key === "Escape" && !e.nativeEvent.isComposing && !e.defaultPrevented && recoveryPanel.current?.open) {
              e.preventDefault();
              closeRecovery(recoveryPanel.current.contains(document.activeElement));
            }
          }}>
          {pending && <section className="draft-recovery" aria-label="恢复未保存的草稿">
            <strong>上次未保存 · {pending.title || "未命名"}</strong>
            <details ref={recoveryPanel}><summary>查看草稿差异</summary>
              <div className="draft-diff" aria-label="草稿与已保存版本对照">
                <button className="close-diff" type="button" onClick={() => closeRecovery(true)}>收起对照</button>
                <VersionComparison previous={baseNote?.notes || ""} current={pending.notes}/>
              </div>
            </details>
            {dirty && <p>请先保存当前编辑，再恢复上次草稿。暂存已暂停。</p>}
            <div className="actions">
              <button className="primary" type="button" disabled={dirty} onClick={() => {
                // If another tab saved a newer version, restore into a separate note.
                const target = baseNote && baseNote.at === pending.at
                  ? {...pending, versions: baseNote.versions}
                  : {...pending, id: newId()};
                setDraft(target);
                setUndoRecovery({before: draft, recovered: pending});
                setPending(null);
                setDirty(true);
                requestAnimationFrame(() => {
                  const field = body.current;
                  if (!field) return;
                  if (field.value !== target.notes) return;
                  // Resume after the changed text without selecting anything the next keystroke could replace.
                  const { newChars, tail } = changedRange(baseNote?.notes || "", target.notes);
                  const caret = newChars.slice(0,newChars.length-tail).join("").length;
                  field.setSelectionRange(caret, caret);
                  field.focus();
                  field.scrollIntoView({block:"nearest"});
                });
              }}>恢复到编辑区</button>
              <button type="button" onClick={() => {
                if (window.confirm("丢弃上次未保存的草稿？已保存记录不受影响。")) setPending(null);
              }}>丢弃草稿</button>
            </div>
          </section>}
          {undoRecovery && <div className="undo-bar recovery-undo">
            <span role="status">已恢复到编辑区，原记录未改动。</span>
            <button type="button" onClick={() => {
              setPending(undoRecovery.recovered);
              setDraft(undoRecovery.before);
              setDirty(false);
            }}>撤回恢复</button>
          </div>}
          <section className="note-editor" aria-label="编辑记录" onFocus={() => closeRecovery()}>
            <p id="note-status" tabIndex={-1} role="status" aria-busy={importing}>{message}</p>
            {!draft.title && !draft.notes && !writing && <div className="example-start">
              <div><strong>从一段摘录开始</strong>
                <p>记下材料和想法，拾页会自动整理提纲。</p></div>
              <div className="note-starters"><button type="button" onClick={() => {
                edit({ notes: "材料：\n\n观察：\n\n下一步：" });
                highlight(3);
              }}>插入空白提纲</button>
              <button type="button" onClick={loadExample}>打开阅读笔记示例</button></div>
            </div>}
            <div className="paper-mark" aria-hidden="true">
              <svg viewBox="0 0 44 44" width="42" height="42" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M9 4h20l7 7v28H9z"/><path d="M28 4v9h8M15 20h15M15 26h15M15 32h8"/></svg>
            </div>
            <div className="note-meta">
            <label>
              <span className="field-caption">标题</span>
              <input
                id="note-title" placeholder="给这篇笔记起个标题"
                value={draft.title}
                maxLength={100}
                onChange={(e) => edit({ title: e.target.value })}
              />
            </label>
            <label>
              栏目
              <select
                aria-label="栏目"
                value={draft.kind}
                onChange={(e) => edit({ kind: e.target.value })}
              >
                <option>研习</option>
                <option>问事</option>
                <option>命盘</option>
              </select>
            </label>
            </div>
            <div className="page-tools">
            <div className="section-tools" role="group" data-picked={picked} aria-label={picked ? "选中行归类" : "在正文末尾添加一行"}>
              {picked && <small>选中行标为</small>}

              {sections.map(name =>
                <button key={name} type="button" title={(picked ? "将选中行标为" : "在末尾添加") + name} aria-label={(picked ? "标为" : "添加") + name} onMouseDown={e=>e.preventDefault()} onClick={()=>classify(name)}>{!picked && "＋ "}{name}</button>
              )}
            </div>
              <button className="find-note" type="button" aria-expanded={finding}
                aria-keyshortcuts="Control+f Meta+f" title="在正文中查找 (⌘ / Ctrl + F)"
                onClick={finding ? closeFind : openFind}>
                <svg viewBox="0 0 20 20" width="16" height="16" stroke="currentColor" strokeWidth="1.7" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="5.5"/><path d="m12 12 5 5"/></svg>查找
              </button>
              <button className="read-note" type="button" disabled={!draft.notes.trim()} aria-haspopup="dialog"
                onClick={() => reader.current?.showModal()}>
                <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M2 5q5-3 10 0 5-3 10 0v15q-5-3-10 0-5-3-10 0zM12 5v15"/></svg>预览正文
              </button>
              {!writing && compact && <button type="button" className="outline-command" aria-expanded={inspectorExpanded} aria-controls="note-inspector" onClick={() => {
                setInspectorExpanded(!inspectorExpanded);
                if (!inspectorExpanded) requestAnimationFrame(() => document.getElementById("note-summary-heading")?.focus());
              }}>提纲与历史</button>}
            </div>
            {relabel && <div className="note-relabel" role="status">已更新选中行的分类。<button type="button" onClick={() => {
              edit({notes:relabel.text}); highlight(relabel.start, relabel.end);
            }}>撤销归类</button></div>}
            {finding && <div className="note-find" role="search" aria-label="查找当前正文">
              <input type="text" ref={findInput} maxLength={120} placeholder="查找正文中的字句" aria-label="查找正文"
                value={term} onChange={e=>{ setTerm(e.target.value); setHitIndex(0); }}
                onKeyDown={e=>{
                  if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
                  e.preventDefault();
                  locate(e.shiftKey ? -1 : 0);
                }} />
              <span role="status">{!term ? "" : hits.length ? (currentHit + 1) + " / " + hits.length : "无匹配"}</span>
              <button type="button" disabled={!hits.length} title="上一处 (⇧⌘G)" aria-label="上一处匹配" onClick={()=>locate(-1)}>↑</button>
              <button type="button" disabled={!hits.length} title="下一处 (⌘G)" aria-label="下一处匹配" onClick={()=>locate(1)}>↓</button>
              <button type="button" aria-label="关闭查找" onClick={closeFind}>×</button>
              {hitOffset !== undefined && <button className="find-context" type="button" title="定位到正文，按回车编辑" onClick={()=>locate(0)}>
                {draft.notes.slice(Math.max(0, hitOffset-16), hitOffset)}<mark>{term}</mark>{draft.notes.slice(hitOffset+term.length,hitOffset+term.length+23)}
              </button>}
            </div>}
            <dialog ref={reader} className="reading-sheet" aria-labelledby="reading-title">
              <header><span>{draft.kind}　·　{draft.notes.length.toLocaleString()} 字符</span>
                <button type="button" onClick={() => reader.current?.close()}>返回编辑</button></header>
              <article><h2 id="reading-title">{draft.title || "无标题笔记"}</h2>
                <div className="reading-copy">{draft.notes}</div>
              </article>
            </dialog>
            <div className="writing-area" onKeyDown={e => {
              if (command && e.key === "Escape" && !e.nativeEvent.isComposing) {
                e.preventDefault();
                setCommand(null);
                body.current?.focus();
              }
            }} onBlur={e => {
              if (!e.currentTarget.contains(e.relatedTarget)) setCommand(null);
            }}>
              <label htmlFor="note-body">记录正文</label>
              <textarea ref={body} id="note-body"
                onSelect={e => setPicked(e.currentTarget.selectionEnd > e.currentTarget.selectionStart)}
                aria-label="记录正文"
                aria-describedby="note-length"
                rows={12}
                maxLength={20000}
                value={draft.notes}
                onChange={e => {
                  const {value, selectionStart: pos} = e.currentTarget;
                  edit({ notes: value });
                  const input = e.nativeEvent as InputEvent;
                  if (!input.isComposing && input.inputType === "insertText" && input.data === "/" &&
                    (pos === 1 || value[pos - 2] === "\n") && (!value[pos] || value[pos] === "\n")) {
                    setCommand({offset: pos - 1, index: 0});
                  }
                }}
                onPointerDown={() => setCommand(null)}
                onKeyDown={e => {
                  if (!command || e.nativeEvent.isComposing) return;
                  if (e.key === "Escape") return;
                  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                    e.preventDefault();
                    const step = e.key === "ArrowDown" ? 1 : -1;
                    setCommand({...command, index: (command.index + sections.length + step) % sections.length});
                  } else if (e.key === "Enter") {
                    e.preventDefault();
                    insertCommand(sections[command.index]!);
                  } else if (e.key !== "Tab") setCommand(null);
                }}
                placeholder="写下你的想法，或在空行输入 / 分条记录。"
              />
              {command && <div className="section-menu" role="group" aria-label="插入分条">
                <span role="status">{sections[command.index]} · 回车插入</span>
                {sections.map((name,i) => <button key={name} type="button" aria-pressed={command.index===i}
                  onMouseDown={e=>e.preventDefault()} onClick={()=>insertCommand(name)}>{name}</button>)}
              </div>}
            </div>
            <p className="muted" id="note-length">
              {draft.notes.length.toLocaleString()} / 20,000 字符
            </p>
            <div className="actions editor-save-actions">
              {(dirty || items.some(n => n.id === draft.id)) && (
                <button type="button" className="duplicate-record"
                  disabled={saving || !!stored.error}
                  onClick={() => writeOnce(() => save(true), true)}>
                  另存为副本
                </button>
              )}
              <details className="file-tools" onKeyDown={e=>{
                if (e.key !== "Escape" || !e.currentTarget.open) return;
                e.preventDefault();
                e.currentTarget.open = false;
                e.currentTarget.querySelector("summary")?.focus();
              }}>
                <summary>文件与备份</summary>
                <section className="backup-guide">
                  <strong>换到{nativeWindow ? "网页" : "桌面"}继续写</strong>
                  <p>本机已保存 {items.length} / 50 条。备份全部记录后，在另一端点「打开记录文件」预览并合并。</p>
                  {dirty && <p><b>当前草稿尚未保存。</b>可随备份保留独立副本，或点「下载这篇记录」单独保留。</p>}
                </section>
                <div>
              <button className="save-copy"
                onClick={() =>
                  download(
                    JSON.stringify(
                      { version: 1, note: draft, summary },
                      null,
                      2,
                    ),
                    "shiye-note.json",
                    "application/json",
                  )
                }
              >
                下载这篇记录
              </button>
              <button
                onClick={() =>
                  download(
                    "# " +
                      draft.title +
                      "\n\n" +
                      draft.kind +
                      "\n\n" +
                      draft.notes,
                    "shiye-note.md",
                    "text/markdown",
                  )
                }
              >
                下载文字版
              </button>
              <label className="import-button">
                打开记录文件
                <input
                  id="record-import"
                  type="file"
                  accept=".json,application/json"
                  disabled={importing}
                  aria-label="导入记录文件"
                  onChange={(e) => {
                    void importNote(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>
              <button type="button" onClick={() => exportBackup()} disabled={!!stored.error}>备份全部记录</button>
              {dirty && <button type="button" onClick={() => exportBackup(true)} disabled={!!stored.error}>备份全部记录和当前草稿</button>}
                </div>
              </details>
              {importing ? <button type="button" onClick={cancelImport}>取消导入</button> : null}
              {items.some((n) => n.id === draft.id) ? (
                <button className="delete-record" aria-label="删除记录" title="删除记录"
                  onClick={() => {
                    if (window.confirm(dirty ? "删除这条本机记录并放弃未保存的编辑？" : "删除这条本机记录？建议先导出备份。")) {
                      writeOnce(() => {
                        try {
                          const index = items.findIndex(n=>n.id===draft.id);
                          persist(items.filter((n) => n.id !== draft.id));
                          if (pending?.id === draft.id) setPending(null);
                          setDeleted({note:items[index]!,index});
                          setDraft(blank());
                    setRecordsExpanded(false);
                    setInspectorExpanded(false);
                          setDirty(false);
                          setMessage("记录已删除。");
                        } catch (e) {
                          setMessage(String(e));
                        }
                      });
                    }
                  }}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/></svg>
                </button>
              ) : null}
            </div>
            {restorePlan && <section className="backup-preview" aria-labelledby="restore-title">
              <h3 id="restore-title" tabIndex={-1}>恢复备份</h3>
              <p>{restorePlan.add.length > 0 ? `${restorePlan.add.length} 条待恢复` : "没有待恢复的记录"}{restorePlan.skipped > 0 && `，跳过 ${restorePlan.skipped} 条相同记录`}。</p>
              <p>合并后预计占用 {restorePlan.units.toLocaleString("zh-CN")} / {storageLimit.toLocaleString("zh-CN")} 个存储字符，浏览器可用空间可能更少。</p>
              {restorePlan.units > storageLimit && <p>超过本机记录容量，请先备份并整理旧版本。</p>}
              {restorePlan.keepBoth && <p>有记录与现有内容冲突，两份都会保留。</p>}
              {restorePlan.add.length > 0 && <ul>{restorePlan.add.slice(0, 8).map(note=>
                <li key={note.id}>{note.kind} · {note.title || "未命名"}{note.versions.length > 0 && ` · ${note.versions.length} 个历史版本`}</li>
              )}</ul>}
              {restorePlan.add.length > 8 && <p>另有 {restorePlan.add.length - 8} 条。</p>}
              {items.length + restorePlan.add.length > noteLimit && <p>最多保存 50 条。请先备份并整理现有记录。</p>}
              <div className="actions">
                <button type="button" className="primary" onClick={() => writeOnce(restoreBackup)}
                  disabled={!!stored.error || !restorePlan.add.length || restorePlan.units > storageLimit || items.length + restorePlan.add.length > noteLimit}>恢复{restorePlan.add.length > 0 && ` ${restorePlan.add.length} 条`}</button>
                <button type="button" onClick={cancelImport}>取消</button>
              </div>
            </section>}
          <section className="note-purpose" aria-label="页面用途">
            <p>笔记仅保存在本机。换设备或清除数据前，请先备份。</p>
            <span>按 Ctrl / ⌘ + S 保存</span>
          </section>
            </section>
          <div className="inspector-wrap">
            <aside id="note-inspector" className="note-inspector" hidden={compact && !inspectorExpanded} aria-label="笔记提纲与历史版本"><section className="structured-note" aria-label="笔记提纲">
              <div className="outline-heading"><h3 id="note-summary-heading" tabIndex={-1}>笔记提纲</h3>
                {compact && <button type="button" onClick={() => {
                  setInspectorExpanded(false);
                  document.querySelector<HTMLButtonElement>(".outline-command")?.focus();
                }}>收起</button>}
              </div>
              <p className="muted">
                {draft.notes.trim() ? "点击条目回到原文，选中正文可以重新归类。" : "选中正文，点击上方分类按钮，整行内容会归入提纲。"}
              </p>
              <div className="note-summary-grid">
                {(
                  [
                    { key: "sources", title: "资料来源" },
                    { key: "observations", title: "观察与问题" },
                    { key: "nextSteps", title: "下一步" },
                  ] as const
                ).map((group) => (
                  <article key={group.key}>
                    <h4><button className="outline-jump" type="button"
                      onClick={() => visitSection(group.key, group.key === "observations" ? "观察" : group.title)}
                      title={summary[group.key].length ? "定位下一条" : "添加到正文"}
                      aria-label={(summary[group.key].length ? "定位下一条" : "添加到正文") + group.title}>
                      {group.title}<span aria-hidden="true">{summary[group.key].length || "＋"}</span>
                    </button></h4>
                    {group.key === "nextSteps" && tasks.length ? (
                      <div className="note-tasks">
                        <div className="task-meter">
                          <span role="status">已完成 {finished} / {tasks.length}</span>
                          <button type="button" aria-pressed={pendingOnly}
                            onClick={() => { setPendingOnly(!pendingOnly); setTaskPage(0); }}>只看待办</button>
                        </div>
                        <progress value={finished} max={tasks.length} aria-label="待办进度" />
                        <ul>{taskIndices.slice(currentPage * pageSize, (currentPage+1)*pageSize).map(index => {
                          const task = tasks[index];
                          return <li key={index}>
                            <label><input type="checkbox" checked={task.done} aria-label={task.label}
                              disabled={saving} onChange={() => toggleTask(index)} /></label>
                            <button type="button" className="entry-jump" title="定位到正文"
                              onClick={() => visitSection("nextSteps", "下一步", index)}>{task.label}</button>
                          </li>;
                        })}</ul>
                        {taskPages > 1 && <div className="task-meter">
                          <button type="button" disabled={!currentPage} onClick={() => setTaskPage(currentPage-1)}>上一页</button>
                          <span>{currentPage+1} / {taskPages}</span>
                          <button type="button" disabled={currentPage+1===taskPages} onClick={() => setTaskPage(currentPage+1)}>下一页</button>
                        </div>}
                        <button type="button" className="export-outline" disabled={finished === tasks.length}
                          title="导出标题和所有页的未完成事项，不含其他笔记内容"
                          onClick={() => download(outlineMarkdown(draft.title, summary, "pending"), "shiye-pending.md", "text/markdown;charset=utf-8")}>
                          仅导出未完成待办（{tasks.length - finished}）↓
                        </button>
                        <input hidden id="checklist-file" ref={checklistFile} type="file" accept=".md"
                          onChange={event => {
                            const file = event.currentTarget.files?.[0];
                            event.currentTarget.value = "";
                            if (file) void previewChecklist(file);
                          }}/>
                        <button type="button" className="export-outline" disabled={saving}
                          onClick={() => checklistFile.current?.click()}>从清单同步完成进度 ↑</button>
                        {checklistError && <p role="alert">{checklistError}</p>}
                        {checklist && <div className="task-meter">
                          <p role="status">新增完成 {checklist.applied.length} 项，跳过 {checklist.skipped} 项（重名、已完成或已修改）。只更新勾选。</p>
                          {checklist.applied.length > 0 && <details><summary>查看匹配项</summary>
                            <p>{checklist.applied.slice(0,32).join("、")}{checklist.applied.length > 32 && "…"}</p>
                          </details>}
                          <button type="button" disabled={saving || !checklist.applied.length}
                            onClick={() => {edit({notes: checklist.notes}); setUndoChecklist(draft.notes);}}>确认勾选</button>
                          <button type="button" onClick={() => setChecklist(null)}>取消同步</button>
                        </div>}
                        {undoChecklist !== null && <button type="button" className="export-outline" disabled={saving}
                          onClick={() => edit({notes:undoChecklist})}>撤销同步</button>}
                        {pendingOnly && finished === tasks.length && <p className="muted">全部完成。关闭筛选可查看已完成项。</p>}
                      </div>
                    ) : summary[group.key].length ? (
                      <ul onClick={event => {
                        const item = (event.target as HTMLElement).closest(".entry-jump")?.parentElement;
                        if (item) visitSection(group.key, group.title, Array.prototype.indexOf.call(event.currentTarget.children, item));
                      }}>
                        <SummaryLines lines={summary[group.key]} list />
                      </ul>
                    ) : (
                      <p className="muted">
                        未填写
                      </p>
                    )}
                  </article>
                ))}
              </div>
              {summary.paragraphs.length ? (
                <article>
                  <h4>其他记录</h4>
                  <div className="paragraphs"><SummaryLines lines={summary.paragraphs} /></div>
                </article>
              ) : null}
              {(summary.sources.length + summary.observations.length + summary.nextSteps.length + summary.paragraphs.length) > 0 &&
                <button className="export-outline" type="button" onClick={() => download(outlineMarkdown(draft.title, summary), "shiye-outline.md", "text/markdown;charset=utf-8")}>导出提纲与待办 ↓</button>}
            </section>
            <details>
              <summary>旧版本（保留最近 10 次）</summary>
              {draft.versions.length ? (
                draft.versions.map((r, i) => (
                  <div className="revision" key={i}>
                    <span>{new Date(r.at).toLocaleString("zh-CN")}</span>
                    <button
                      onClick={() => {
                        if (canLeave()) edit({ notes: r.notes });
                      }}
                    >
                      载入为草稿
                    </button>
                    <button type="button" aria-expanded={compared === r}
                      onClick={() => setCompared(compared === r ? null : r)}>
                      {compared === r ? "收起对比" : "比较完整正文"}
                    </button>
                    {compared === r ? <VersionComparison previous={r.notes} current={draft.notes} /> : <p>{r.notes.slice(0, 120)}</p>}
                  </div>
                ))
              ) : (
                <p>修改正文并再次保存后，可以在这里找回上一版。</p>
              )}
            </details>
          </aside></div></div>
        <section id="help" className="help">
          <h2>使用说明</h2>
          <p>用“材料”摘录原文，“观察”记录想法，“下一步”列出计划。右侧会自动整理提纲。</p>
          <p>
            “下载这篇记录”可留作下次编辑，“下载文字版”适合分享。换设备前先保存草稿，再备份全部记录。到新设备上点“打开记录文件”恢复。
          </p>
        </section>
          </main>
        </div>
      </div>
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <ProductBoundary fallback={<main className="recovery-panel" role="alert"><h1>页面未能显示</h1><p>已保存的浏览器记录仍保留。重新载入可能丢失未保存的编辑；请先保留当前标签页，再决定是否继续。</p><button type="button" onClick={() => { if (window.confirm('重新载入页面？未保存的编辑可能丢失。')) window.location.reload(); }}>重新载入</button></main>}><Demo /></ProductBoundary>,
);
