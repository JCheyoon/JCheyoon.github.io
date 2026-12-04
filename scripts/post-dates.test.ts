// 발행 날짜 검사와 pre-push 훅의 테스트. 임시 git 저장소를 만들어 실제 스크립트를 실행한다.
// 실행: npm run test:dates
import { afterEach, beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkPosts, readPostSources } from "../src/lib/content-rules.ts";

const SCRIPT = fileURLToPath(new URL("./post-dates.ts", import.meta.url));
const TODAY = new Intl.DateTimeFormat("en-CA").format(new Date());
const KO = "src/content/posts/a.md";
const EN = "src/content/posts/en/a.md";

let root: string;
const git = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();

const post = (status: string, created: string, published = "", translated = false) =>
  `---\nslug: a\nstatus: ${status}\n${translated ? "lang: en\ntranslated_from: ko\n" : ""}created_at: ${created}\npublished_at:${published && ` ${published}`}\n---\n\ncreated_at: 2000-01-01\n`;

function commit(files: Record<string, string>) {
  for (const [path, text] of Object.entries(files)) writeFileSync(join(root, path), text);
  git("add", "-A");
  git("commit", "-qm", "c", "--allow-empty");
}

const run = (mode: string, input = "") => spawnSync("node", [SCRIPT, mode], { cwd: root, encoding: "utf8", input });
/** git이 pre-push 훅에 넘기는 것과 같은 줄을 넣는다 */
const prePush = (sha = git("rev-parse", "HEAD")) => run("pre-push", `refs/heads/x ${sha} refs/heads/x ${"0".repeat(40)}\n`);
const read = (path: string) => readFileSync(join(root, path), "utf8");
const merged = () => git("update-ref", "refs/remotes/origin/master", "HEAD");

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "post-dates-"));
  git("init", "-q");
  git("config", "user.email", "test@example.com");
  git("config", "user.name", "test");
  git("config", "core.hooksPath", "/dev/null");
  mkdirSync(join(root, "src/content/posts/en"), { recursive: true });
  commit({});
  merged();
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("pre-push", () => {
  test("새로 발행하는 글의 작성일이 오늘이 아니면 막는다", () => {
    commit({ [KO]: post("published", "2000-01-01", TODAY) });
    const result = prePush();
    assert.equal(result.status, 1);
    assert.match(result.stderr, /a\.md.*created_at.*2000-01-01/);
  });

  test("발행일만 지난 날짜여도 막는다", () => {
    commit({ [KO]: post("published", TODAY, "2000-01-01") });
    assert.match(prePush().stderr, /published_at/);
  });

  test("작업 트리가 아니라 push하는 커밋을 본다", () => {
    commit({ [KO]: post("published", "2000-01-01", "2000-01-01") });
    writeFileSync(join(root, KO), post("published", TODAY, TODAY));
    assert.equal(prePush().status, 1);
  });

  test("두 글의 날짜가 오늘이면 통과한다", () => {
    commit({ [KO]: post("published", TODAY, TODAY), [EN]: post("published", TODAY, TODAY, true) });
    const result = prePush();
    assert.equal(result.status, 0, result.stderr);
  });

  test("이미 master에 발행된 글과 draft는 보지 않는다", () => {
    commit({ [KO]: post("published", "2000-01-01", "2000-01-01") });
    merged();
    commit({ [EN]: post("draft", "2000-01-01", "", true) });
    const result = prePush();
    assert.equal(result.status, 0, result.stderr);
  });

  test("원문이 이미 발행됐으면 나중에 내는 번역본의 작성일은 원문 값이다", () => {
    commit({ [KO]: post("published", "2000-01-01", "2000-01-01") });
    merged();
    commit({ [EN]: post("published", "2000-01-01", TODAY, true) });
    const result = prePush();
    assert.equal(result.status, 0, result.stderr);
  });

  test("브랜치 삭제는 통과한다", () => assert.equal(prePush("0".repeat(40)).status, 0));
});

describe("stamp", () => {
  test("새로 발행하는 두 글의 날짜를 오늘로 바꾸고 본문은 두지 않는다", () => {
    commit({ [KO]: post("published", "2000-01-01", "2000-01-02"), [EN]: post("published", "2000-01-03", "2000-01-02", true) });
    assert.equal(run("stamp").status, 0);
    for (const path of [KO, EN]) {
      assert.match(read(path), new RegExp(`^created_at: ${TODAY}\\npublished_at: ${TODAY}$`, "m"));
      assert.match(read(path), /\ncreated_at: 2000-01-01\n$/);
    }
  });

  test("나중에 내는 번역본은 작성일을 원문에 맞추고 원문은 두지 않는다", () => {
    commit({ [KO]: post("published", "2000-01-01", "2000-01-01") });
    merged();
    commit({ [EN]: post("published", TODAY, "2000-01-05", true) });
    run("stamp");
    assert.match(read(EN), new RegExp(`^created_at: 2000-01-01\\npublished_at: ${TODAY}$`, "m"));
    assert.match(read(KO), /^published_at: 2000-01-01$/m);
  });
});

describe("check:content", () => {
  test("원문과 번역본의 created_at이 다르면 draft여도 오류다", () => {
    commit({ [KO]: post("draft", "2000-01-01"), [EN]: post("draft", "2000-01-02", "", true) });
    assert.match(checkPosts(readPostSources(root)).errors.join("\n"), /created_at/);
  });
});
