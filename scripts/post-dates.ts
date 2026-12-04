#!/usr/bin/env node
// 새로 발행하는 글(origin/master에서는 published가 아닌 글)의 날짜를 push하는 날로 맞춘다(SPEC §5.1).
//   node scripts/post-dates.ts stamp     작업 트리의 날짜를 오늘로 고친다
//   node scripts/post-dates.ts pre-push  git pre-push 훅. push하는 커밋의 날짜가 오늘이 아니면 막는다
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { basename, dirname } from "node:path";
import { LANG_DIRS, readPostSources, splitPost, type PostSource } from "../src/lib/content-rules.ts";

const BASE = "origin/master";

const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8" });

function sourcesAt(rev: string): PostSource[] {
  const dirs = Object.entries(LANG_DIRS) as [PostSource["dirLang"], string][];
  return git("ls-tree", "-r", "--name-only", rev, "--", LANG_DIRS.ko)
    .split("\n")
    .flatMap((path) => {
      const dirLang = dirs.find(([, dir]) => dir === dirname(path))?.[0];
      if (!dirLang || !path.endsWith(".md")) return [];
      return [{ path, dirLang, name: basename(path, ".md"), raw: git("show", `${rev}:${path}`) }];
    });
}

function frontOf(source: PostSource): Record<string, unknown> {
  const split = splitPost(source.raw);
  return "error" in split ? {} : split.front;
}

/** 새로 발행하는 글마다 있어야 하는 날짜 */
function expectedDates(sources: PostSource[], base: PostSource[]) {
  const today = new Intl.DateTimeFormat("en-CA").format(new Date());
  const published = new Map(base.filter((s) => frontOf(s).status === "published").map((s) => [s.path, frontOf(s)]));
  return sources
    .filter((s) => frontOf(s).status === "published" && !published.has(s.path))
    .map((source) => {
      // 짝이 이미 발행돼 있으면(나중에 내는 번역본) 두 언어의 작성일이 같도록 그 값을 따른다
      const pair = [...published].find(([path]) => basename(path) === basename(source.path))?.[1];
      return { source, dates: { created_at: String(pair?.created_at ?? today), published_at: today } };
    });
}

function stamp() {
  for (const { source, dates } of expectedDates(readPostSources(), sourcesAt(BASE))) {
    const [, head, rest] = /^(---\r?\n[\s\S]*?\r?\n---)([\s\S]*)$/.exec(source.raw)!;
    let next = head;
    for (const [field, value] of Object.entries(dates)) next = next.replace(new RegExp(`^${field}:.*$`, "m"), `${field}: ${value}`);
    if (next === head) continue;
    writeFileSync(source.path, next + rest);
    console.log(`${source.path}: created_at ${dates.created_at}, published_at ${dates.published_at}`);
  }
}

function prePush() {
  // 한 줄: <local ref> <local sha> <remote ref> <remote sha>. 삭제하는 ref의 local sha는 0으로만 되어 있다
  const shas = readFileSync(0, "utf8")
    .split("\n")
    .map((line) => line.split(" ")[1])
    .filter((sha) => sha && !/^0+$/.test(sha));
  if (shas.length === 0) return;
  const base = sourcesAt(BASE);
  const errors = shas.flatMap((sha) =>
    expectedDates(sourcesAt(sha), base).flatMap(({ source, dates }) =>
      Object.entries(dates)
        .filter(([field, value]) => String(frontOf(source)[field]) !== value)
        .map(([field, value]) => `${source.path}: ${field}가 ${frontOf(source)[field]}다. ${value}여야 한다`),
    ),
  );
  if (errors.length === 0) return;
  console.error([...errors, "push를 막았다. npm run dates:stamp 로 날짜를 맞추고 커밋한 뒤 다시 push한다."].join("\n"));
  process.exit(1);
}

const mode = process.argv[2];
if (mode === "stamp") stamp();
else if (mode === "pre-push") prePush();
else {
  console.error("사용법: node scripts/post-dates.ts stamp|pre-push");
  process.exit(2);
}
