---
title: Building an Agent Harness
slug: harness-1
description: "I got tired of setting up the same rules and skills in every project, so I decided to build a shared harness. First, I measured 60 days of Claude Code session logs: 57% of edits went through Bash and skipped my hooks, and every session that edited files ended without a check after the last edit. So I decided to fix the inner loop first."
category: ai
tags:
  - ai
  - harness
status: published
lang: en
translated_from: ko
ai_assisted: true
audience: Developers who use coding agents like Claude Code at work, find that rule documents alone do not reduce mistakes, and are thinking about hooks, checks, and worker setups
search_intent: I want to know what to measure before building a working environment (harness) for a coding agent, and what problems I can find in my own agent usage logs
created_at: 2026-12-04
reviewed_at: 2026-12-04
reviewed_by: cheyoon
review_notes: "번역 점검 8개 항목 통과. '눈으로 검증하다' 표현을 작성자가 고친 뒤 승인."
published_at: 2026-12-04
updated_at:
disclosure:
series: Building a Claude Code Harness
series_order: 1
linkedin: false
---

I was working on three personal projects and one work project at the same time, and setting up the same rules and skills again in each one started to bother me. So I wanted a shared harness that I could use in any project. Before building it, I looked at 60 days of my Claude Code usage logs and measured the correction rate, how files were edited, and whether anything was checked after an edit. The problem was in the inner loop (one work cycle where the agent changes code and checks it right away).

In the React Native app work in particular, **57% of file edits went through Bash, which skips the edit hooks**, and **every session that edited files ended without any check after the last edit**. So I decided to spend the first week on deterministic checks (hooks, guards, and gates that must pass before moving to the next step).

This is the first post in the series. It covers what I measured, how I measured it, and what I decided.

## What I measured and why

This is how my first request went: analyze my agent usage logs, look at pstack, a public Cursor plugin, and design a development setup for me with "one paid manager agent + N local worker agents."

These are the principles I wrote into the request.

- Trust does not come from blind faith. It comes from investing in the environment. Design the codebase and the verification setup so that the agent can only make the right choices.
- If the inner loop produces slop (careless, low-quality output), automation only adds more slop and token cost. Go deep first, then go parallel.
- The priority order is deterministic constraints (architecture, lint, types, tests) → runtime verification → rules in natural language.
- Prevent mistakes with lint and structure, not with rule documents.
- Add outer loop automation (background agents, automatic PRs) only after the foundation is solid.

To follow "go deep first," I had to know how deep my inner loop was at that point. So I made a baseline measurement step 1, ahead of the design.

## Measurement setup

| Item | Value |
|---|---|
| Data | Claude Code session logs from a React Native app repository |
| Period | The 60 days up to 2026-11-30 |
| Log location | `~/.claude/projects/<project>/<session id>.jsonl` |
| Tool | My own retrospective script, `cc_retro.py` (Python) |

The measurement date (2026-11-30) is different from the date this post was published.

## How I measured

`cc_retro.py` reads the session logs and counts the following.

- Correction rate: the share of user prompts that correct the agent (classified with a regex)
- Tool calls that were rejected or blocked by a hook
- Verification compared to edits: whether tests, builds, or lint ran after files were changed
- File edits made through Bash: edits that did not go through the Edit/Write tools, such as `sed -i`, heredocs, or scripts
- Commands that failed repeatedly and prompts that were repeated

This is the command I ran.

```bash
python3 cc_retro.py --since 60 --project <project>
```

To compare by the same standard four weeks later, I wrote down the script's sha256 in the design document. If the script changes, I will recalculate the baseline first.

## Results

| Metric | Value | Target in 4 weeks |
|---|---|---|
| File edits made through Bash | 57% | Under 10% |
| Sessions that ended without a check after the last edit | 100% | 20% or less |
| Correction rate (regex) | 10% (23 of 241) | 6% or less |
| Correction rate (random sample judged by hand, all projects) | About 13% | 8% or less |

The report also gives advice for the numbers. If the correction rate is over 15%, clean up the foundation before automating the outer loop. If 30% or more of editing sessions go without verification, force lint and type checks with a `PostToolUse` hook and tests with a `Stop` hook. My correction rate of 10% was below the 15% line. On the verification side, though, every session that changed files ended without a check after the last edit, so I decided I needed hooks.

## What the numbers mean

### Why 57% Bash edits is a problem

Claude Code hook [matchers filter by tool name](https://code.claude.com/docs/en/hooks). So a hook attached to `Edit|Write` did not run when the agent changed files through Bash. Even if I forced lint with an edit hook, more than half of the edits were going around it. It is also harder for a person to review, because you see a script that is hard to read instead of a diff.

### 100% of sessions ending without a check

Every single session that changed files ended without a check after the last edit. That is because I had decided to always do the checking myself. But if I ran several workers in this state, the only thing that would grow is the amount I had to look at.

So I wrote this as the first sentence of the design document: "The current bottleneck is not parallelism but the inner loop." Week 1 would go to deterministic gates, and running local workers in parallel would start in week 3, after those gates passed.

### I questioned the classifier first

The 10% correction rate is the share of prompts that a regex labeled as a "correction." To find out how accurate the regex was, I labeled 134 prompts by hand. The reported correction rates in the table below are based on 1,001 prompts from all my projects, not just the one app.

| Classifier | Precision | Recall | Reported correction rate |
|---|---|---|---|
| Old regex | 65% | 32% | 6.6% |
| New regex | 93% | 75% | 10.7% |

The new regex was tuned on those same labels, so its numbers are likely better than reality. So I also judged a random sample by hand to estimate the real correction rate, and got about 13.3%.

The 10% baseline in the results table was measured with the regex before the fix, and I left the baseline regex unchanged. I knew that questions such as "What are the conditions for running the EAS build again…" were wrongly counted as corrections, but I thought comparing by the same standard four weeks later mattered more. Instead, I decided to look at the hand-judged correction rate as well.

### What the numbers did not decide

The measurement told me what to block first, but not what to learn from or how to block it. After the design started, I had to correct the agent twice on this.

- Installing pstack as it was is not what I wanted. I wanted a proposal fitted to my work, one I could use in my other projects too, not only this one. I gave the name cystack to the skill that would hold my way of working.
- Just following my existing rules was not what I wanted either. I asked back whether it had actually looked at pstack's rules and skills when adapting them, and told it not to blindly trust my rules.

What I meant was: do not treat pstack or my existing rules as the right answer, but compare the two and choose.

## Limitations

- The baseline is only 60 days of logs from one person's project. There are not many sessions, so the percentages could swing a lot.
- "Verification" was judged by command names (test, jest, build, verify, tsc, eslint, and so on). It cannot count checks where a person ran the app and looked at it.
- The correction rate depends on a regex, and its recall is low. The hand-judged sample has a wide confidence interval.
- A comparison four weeks later cannot separate the effect of the harness from the effect of doing different kinds of work.

## How to reproduce it

1. Claude Code session logs are stored as JSONL files per project under `~/.claude/projects/`.
2. Separate user prompts (excluding tool results, summaries, and pasted blocks) from tool calls.
3. Count Edit/Write calls separately from Bash calls that write files (`sed -i`, `>` redirects, heredocs, scripts).
4. For each session, check whether a verification command ran after the last edit.
5. Label a random sample by hand and check the precision of your correction classifier first.
6. Write down the hash of your counting script, and measure again with the same script four weeks later.

The next post covers what I built to bring these numbers down: guards that block with checks instead of rules, and hooks that run on edit and on session end.
