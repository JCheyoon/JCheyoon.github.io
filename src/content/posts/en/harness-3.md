---
title: "Building a Harness: Delegating Code to Local Workers"
slug: harness-3
description: "I split the work so a manager agent handles design and review and local model workers write the code. This post covers the runner I built with briefs, a git worktree per worker and mechanical checks, plus how I fixed two problems: the manager committing code itself, and a worker that never finished."
category: ai
tags:
  - ai
  - harness
  - claude-code
  - local-llm
status: published
lang: en
translated_from: ko
ai_assisted: true
audience: Developers thinking about handing implementation work to a local model
search_intent: I want to know how to split work between a manager agent and local LLM workers, and how to check their results so I can trust them
created_at: 2026-12-14
reviewed_at: 2026-12-14
reviewed_by: cheyoon
review_notes: "8개 항목 점검 통과. 표현집에 없던 3개(코드를 맡기다, 규칙에 구멍, 어긋난 것)는 작성자가 고른 표현으로 반영한 뒤 작성자 승인."
published_at: 2026-12-14
updated_at:
disclosure:
series: Building a Claude Code Harness
series_order: 3
linkedin: false
---

After building checks in [part 2](/en/post/harness-2/), I split off the job of writing code. A Claude session is the manager and owns design, review and proof, and workers write the code. Workers run on a local model on my Mac mini first (I upgraded it along the way, and it's now `Qwen/Qwen4-35B-A3B`). If that fails, the work goes to a Claude subagent (Sonnet). This post covers the runner that lets me trust what a worker hands back, and two things that went wrong once I ran it.

## Requirements

My first request was for a setup with "one paid manager agent and N local worker agents." The point was separation: whoever writes the code shouldn't be the one who reviews it.

To hand work to a worker, I needed this:

- A worker can tell from one document what to do and where to stop.
- Workers don't mix with each other or with my own working folder.
- A script checks the work first, instead of taking the worker's word that it's "done."
- Workers don't touch push, PRs or the issue tracker.

## Where I had doubts

### What if a worker changes the checks to get them to pass?

If all you say is "keep fixing until the checks pass," weakening the checks is also a way to pass. A worker can turn lint off, skip a test or raise a timeout. So I didn't stop at writing "don't do this" in the worker rules. I had the runner read the diff and reject it.

### What if the starting point is already broken?

If the starting code fails the checks, a worker ends up editing files it doesn't own to fix failures it didn't cause. So before it starts a worker, the runner runs the checks once on the starting commit. If they fail, or the code isn't formatted, it doesn't run.

## Implementation

### The brief

The manager splits the work into slices and writes a brief for each one. A slice is the set of files one worker owns, plus a check that proves the work. The first brief I made to try it out looked like this.

```text
slice: sum
branch: feature/sum
base: <a commit that passes the checks>
owns: lib/game/probeSum.ts lib/game/probeSum.test.ts

# Goal
Give game code one pure helper that totals item weights.

# Contract (fixed by the manager; do not change)
- export function sumWeights(items: readonly { weight: number }[]): number

# Done when
- [ ] the check command prints only PASS lines
- [ ] lib/game/probeSum.test.ts covers: empty list, normal sum, negative weight throws, NaN throws

# Out of scope
Every other file.
```

`owns` lists the files the worker may change, and `Contract` is the part the manager decides and the worker can't change.

### The runner

`run-worker.sh <brief>` works in this order.

1. It creates a new git worktree for the slice.
2. It runs the checks on the starting commit. If they fail, it stops here.
3. It blocks the worker's push URL and replaces the GitHub token with a value that doesn't work.
4. It runs the worker, with two attempts at most.
5. After each attempt, it checks the following by script.

| Check | Fails when |
|---|---|
| Commits | There is no commit |
| Ownership | A file outside `owns` changed |
| Gate | A lint, test or build config changed; `eslint-disable`, `@ts-ignore` or `as any` was added; a test was deleted or skipped; or a timeout or retry value was raised |
| Checks | The project's check command fails |
| Working tree | The checks changed files (the formatter wasn't run before the commit) |

If everything passes, the result is `PASS`. If not, it's `ESCALATE`, and the same brief and report go to a new Claude subagent. A `PASS` doesn't replace review. The manager reads the report and the diff before bringing the work into the issue branch.

## Verification

### A toy task first

Before any real work, I tried the runner with the sum function above. The second run finished in about three minutes.

### Real work

I split screen work into slices and handed them out. Among the slices that have a runner report, local workers passed three on the first attempt. One of them, the verification code screen, changed 10 files. Claude subagents handled the other slices.

### Problem 1: the manager committed code itself

It said it would hand the work to workers, but the manager first wrote and committed a bottom button layout that two screens shared. From its report, it looked like only the tests had been handed off, so I asked why it had committed first.

The cause was the delegation rule. The manager's work notes said that "the manager builds the shared base, following delegate step 1." There was a loophole in the rule. I fixed two things.

- Rule: the manager writes no app code, not even a shared base. A shared base is its own slice that goes to a worker first, and its commit becomes the starting point for the next slices.
- Check: if the work is recorded as delegated to a `worker` and there is app code that didn't come from a passing worker result, the commit gate blocks it. I ran the problem commit through this check again and confirmed it gets caught.

### Problem 2: a worker never finished

The local worker on the sign-up screens still hadn't finished after about two hours. I asked twice whether the result was in, then stopped the worker and gave the same brief to Sonnet. That didn't pass at first either: it left no commit, and lint failed. A new subagent picked it up and finished it.

I added these to the runner:

- One attempt can't run longer than 40 minutes.
- If the working folder doesn't change for 15 minutes, the runner stops the worker and goes straight to `ESCALATE`.
- Only one worker at a time runs on a local model, and the others wait.
- A local worker can't read `node_modules`, `.env` or credentials. The brief names the APIs it needs.

## What's left

- I didn't measure the time and tokens for local workers and subagents separately.
- The gate check reads the diff with regular expressions. Like the guard in part 2, it can miss some shapes.
- Passing the runner's checks doesn't tell me whether a screen looks right.

The next part is about that last problem: running the app for real and checking the screens.
