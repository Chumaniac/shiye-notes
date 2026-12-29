import assert from "node:assert/strict";
import { summarizeNote, outlineMarkdown } from "../demo-summary.ts";
const result = summarizeNote(
  "材料：合成阅读材料\n\n观察：保留原话\n补充观察\n\n下一步：周五核对",
);
assert.deepEqual(result.sources, ["合成阅读材料"]);
assert.deepEqual(result.observations, ["保留原话", "补充观察"]);
assert.deepEqual(result.nextSteps, ["周五核对"]);
assert.deepEqual(summarizeNote("<script>literal</script>").paragraphs, [
  "<script>literal</script>",
]);
assert.deepEqual(summarizeNote("").nextSteps, []);
assert.throws(() => summarizeNote("a".repeat(20001)));
assert.equal(
  summarizeNote("下一步：修改后的任务").nextSteps[0],
  "修改后的任务",
);
console.log(
  "PASS: literal note section grouping, edit recomputation, empty input and capacity",
);

// Seeded random notes: rules the summary relies on but states nowhere else.
function prng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const random = prng(20261208);
const pick = (items) => items[Math.floor(random() * items.length)];
const headings = ["材料", "资料来源", "来源", "问题", "观察", "结论", "下一步", "待办"];
const words = ["读完第三章", "原话：保留", "核对 2 处", "<b>literal</b>", "a:b", "下一步再说", "  缩进", "尾随空格  "];
const lists = ["sources", "observations", "nextSteps", "paragraphs"];
for (let round = 0; round < 500; round++) {
  const lines = [], expected = [];
  for (let index = 0, count = Math.floor(random() * 14); index < count; index++) {
    const kind = random();
    if (kind < .2) lines.push(pick(["", "   ", "\t"]));
    else if (kind < .55) {
      const content = random() < .25 ? "" : pick(words);
      lines.push(pick(["", " "]) + pick(headings) + pick(["", " "]) + pick([":", "："]) + pick(["", " "]) + content);
      if (content.trim()) expected.push(content.trim());
    } else {
      // A plain line never starts with a heading here, so it must survive as written.
      const content = pick(words.filter((word) => !headings.some((heading) => word.trim().startsWith(heading))));
      lines.push(content);
      expected.push(content.trim());
    }
  }
  const text = lines.join("\n"), summary = summarizeNote(text);
  const entries = lists.flatMap((name) => summary[name]);
  assert.equal(summary.schema, "ordarc.note-summary/v1");
  assert.deepEqual([...entries].sort(), [...expected].sort(), "a line was lost, duplicated or altered: " + JSON.stringify(text));
  assert.ok(entries.every((entry) => entry && entry === entry.trim()));
  for (const name of lists) {
    let from = 0;
    for (const entry of summary[name]) {
      const at = expected.indexOf(entry, from);
      assert.ok(at >= 0, "entries left their original order");
      from = at + 1;
    }
  }
  // The same note with Windows or old Mac line endings reads the same.
  assert.deepEqual(summarizeNote(text.replaceAll("\n", "\r\n")), summary, "CRLF changed the summary: " + JSON.stringify(text));
  // Saving a note again never changes its summary.
  assert.deepEqual(summarizeNote(text), summary);
}
assert.deepEqual(summarizeNote("材料：甲\r\n\r\n观察：乙\r\n下一步：丙"), summarizeNote("材料：甲\n\n观察：乙\n下一步：丙"));
assert.equal(summarizeNote("a".repeat(20000)).paragraphs.length, 1);
for (const value of [null, undefined, 3, ["a"], {}]) assert.throws(() => summarizeNote(value));
console.log("PASS: 500 seeded notes keep every line once, in order, with any line ending");

import { searchNotes } from "../demo-summary.ts";
const notes = [{title:"A",kind:"研习",notes:"🍂 [a].* 阅读"}];
assert.equal(searchNotes(notes, " [A].* ")[0].hit.index, 3);
assert.equal(searchNotes(notes, "研习")[0].hit, null);
assert.equal(searchNotes(notes, "(.*)").length, 0);
assert.equal(searchNotes(notes, " ").length, 1);

const repeated = "材料：春天🌱  \n  观察：春天🌱\n春天🌱\n下一步：再读";
const offsets = [];
summarizeNote(repeated, (group, start, end) => {
  if (group === "observations") offsets.push([start, repeated.slice(start, end)]);
});
assert.deepEqual(offsets, [[repeated.indexOf("春天", 8), "春天🌱"], [repeated.lastIndexOf("春天"), "春天🌱"]]);
assert.match(outlineMarkdown("",result), /## 下一步\n\n- \[ \] 周五核对/);
assert.ok(!outlineMarkdown("书", summarizeNote("材料：<img src=x>")).includes("<img"));

const todo = outlineMarkdown("摘录", summarizeNote("待办：[x] 第一个\n- [ ] 第二个\n第三个"));
assert.ok(todo.includes("- [x] 第一个\n- [ ] 第二个\n- [ ] 第三个"));

const privateNote = summarizeNote("前言\n材料：原始资料\n观察：私人批注\n下一步：[X] 已办\n- [ ] <明天>\n再查一次\n再查一次");
assert.equal(outlineMarkdown("摘录", privateNote, "pending"),
  "# 摘录\n\n## 下一步\n\n- [ ] &lt;明天&gt;\n- [ ] 再查一次\n- [ ] 再查一次\n");
assert.equal(outlineMarkdown("", summarizeNote("待办：- [x] 完成"), "pending"), "");
assert.match(outlineMarkdown("摘录", privateNote), /私人批注/);
assert.match(outlineMarkdown("摘录", privateNote), /- \[x\] 已办/);

import { mergeChecklist } from "../demo-summary.ts";
const note = "来源：A\n待办：- [ ] A*<!\n  B  \nB\nC\n[x] D\nE";
const changed = outlineMarkdown("手记", summarizeNote(note), "pending").replaceAll("[ ]", "[x]") + "- [ ] E\n- [x] unknown\n";
const merged = mergeChecklist("手记", note, changed);
assert.equal(merged.notes, note.replace("[ ]", "[x]").replace("\nC","\n[x] C"));
assert.deepEqual(merged.applied, ["A*<!", "C"]);
assert.equal(merged.skipped, 4);
assert.deepEqual(mergeChecklist("手记", merged.notes, changed).applied, []);
assert.throws(() => mergeChecklist("别的笔记",note,changed));
assert.throws(() => mergeChecklist("手记",note,"# 手记\n- [X] C"));
