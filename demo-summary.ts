export type NoteSummary = {
  schema: "ordarc.note-summary/v1";
  sources: string[];
  observations: string[];
  nextSteps: string[];
  paragraphs: string[];
};
// Literal section grouping, with no inference or business calculation. Recomputed for every saved version.
type Section = keyof Omit<NoteSummary, "schema">;
export function summarizeNote(text: string, onEntry?: (group: Section, start: number, end: number) => void): NoteSummary {
  if (typeof text !== "string" || text.length > 20000)
    throw Error("记录正文最多20,000字符。");
  const result: NoteSummary = {
    schema: "ordarc.note-summary/v1",
    sources: [],
    observations: [],
    nextSteps: [],
    paragraphs: [],
  };
  let section: Section = "paragraphs";
  let offset = 0;
  for (const raw of text.split("\n")) {
    const end = offset + raw.trimEnd().length;
    offset += raw.length + 1;
    const line = raw.trim();
    if (!line) continue;
    const match = line.match(/^(材料|资料来源|来源|问题|观察|结论|下一步|待办)\s*[:：]\s*(.*)$/s);
    if (!match) {
      result[section].push(line);
      onEntry?.(section, end - line.length, end);
      continue;
    }
    section = ["材料", "资料来源", "来源"].includes(match[1]!)
      ? "sources"
      : ["下一步", "待办"].includes(match[1]!)
        ? "nextSteps"
        : "observations";
    if (match[2]) {
      result[section].push(match[2]);
      onEntry?.(section, end - match[2].length, end);
    }
  }
  return result;
}


// Search saved text only. Keep offsets in the original UTF-16 string for textarea selection.
export function searchNotes<T extends {title:string;kind:string;notes:string}>(items:T[], query:string) {
  const term = query.trim();
  if (!term) return items.map(note => ({note, hit:null}));
  const literal = new RegExp(term.replace(/[.*+?^$}{()|[\]\\]/g, "\\$&"), "iu");
  return items.flatMap(note => {
    const hit = literal.exec(note.notes);
    return hit || literal.test(note.title) || literal.test(note.kind) ? [{note,hit}] : [];
  });
}

// Keep completion in the note itself, so plain text, history and backups agree.
export function readTask(line: string) {
  const marker = /^(?:- )?\[([ xX])\]\s+(?=\S)/u.exec(line);
  return {done: !!marker && marker[1] !== " ", label: line.slice(marker?.[0].length ?? 0)};
}

// Export a reading outline, not a backup. Keep user text literal in Markdown readers.
export function outlineMarkdown(title: string, note: NoteSummary, scope: "all" | "pending" = "all"): string {
  const literal = (s: string) => s.replace(/[\\`*_{}[\]()#+.!|~-]/g, "\\$&")
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  if (scope === "pending") {
    const nextSteps = note.nextSteps.filter(line => !readTask(line).done);
    if (!nextSteps.length) return "";
    note = {schema: note.schema, sources: [], observations: [], paragraphs: [], nextSteps};
  }
  const sections = [
    ["资料来源", note.sources, "- "],
    ["观察与问题", note.observations, "- "],
    ["下一步", note.nextSteps, "- [ ] "],
    ["其他记录", note.paragraphs, "- "],
  ] as const;
  const blocks = ["# " + literal(title.trim() || "无标题笔记")];
  for (const [heading, lines, prefix] of sections) {
    if (lines.length) blocks.push("## " + heading + "\n\n" + lines.map(line => {
      if (lines !== note.nextSteps) return prefix + literal(line);
      const task = readTask(line);
      return (task.done ? "- [x] " : "- [ ] ") + literal(task.label);
    }).join("\n"));
  }
  return blocks.join("\n\n") + "\n";
}
