---
title: "Building a Harness: Checks Instead of Rules"
slug: harness-2
description: 57% of file edits went through Bash, skipping the edit hook, and every editing session ended without a check. Instead of writing more rules, I used Claude Code hooks to build a guard that blocks Bash file writes, a lint run right after each edit, and a check when the session ends, then fixed the guard with a new test for each false positive.
category: ai
tags:
  - ai
  - harness
  - claude-code
status: published
lang: en
translated_from: ko
ai_assisted: true
audience: Developers who use coding agents like Claude Code at work, keep seeing the same mistakes even with rule files like CLAUDE.md, and want to block them with hooks
search_intent: I want to know how to use Claude Code hooks (PreToolUse, PostToolUse, Stop) to actually block an agent's rule breaks and force a check after edits
created_at: 2026-12-07
reviewed_at: 2026-12-07
reviewed_by: cheyoon
review_notes: "8개 항목 점검 통과. 표현집에 없던 3개(규칙은 읽혀도 지켜지지 않음, 룰을 다듬다, 오탐)는 작성자가 고른 표현으로 바꾼 뒤 작성자 승인."
published_at: 2026-12-07
updated_at:
disclosure:
series: Building a Claude Code Harness
series_order: 2
linkedin: false
---

The numbers from [part 1](/en/post/harness-1/) pointed at two things. In my React Native app work, 57% of file edits went through Bash, which skips the edit hook, and every session that edited files ended with no check after the last edit. This post is about how I tried to bring those numbers down by building checks instead of writing more rules. I built a guard that inspects Bash commands before they run, a hook that runs lint right after an edit, and a hook that runs checks when the session ends. Then I used tests to confirm both sides: commands that should be blocked and commands that shouldn't.

## Requirements

In part 1, I set the order of priority: deterministic constraints first, then runtime checks, then natural-language rules. Mistakes get blocked by checks, not by rule files.

The app is built with Tamagui, and my rules said not to hard-code style values but to use the values from the design tokens. The agent still put in hard-coded values several times. The agent read the rule. It just didn't always follow it.

So here's what I decided to build in week 1:

- Project files are changed only with the Edit/Write tools. Writing files through Bash gets blocked.
- Every file change runs lint right away.
- Checks run before a session ends.

The bar for done was "Are commands that break the rules actually blocked?" I also checked that commands that follow the rules don't get blocked.

## What I looked up

| Source | What I used |
|---|---|
| [Claude Code hooks docs](https://code.claude.com/docs/en/hooks) | The `PreToolUse`, `PostToolUse` and `Stop` events, `matcher` filtering by tool name, and blocking a tool call with exit code 2 |
| The measurement report from part 1 | Its advice: if more than 30% of editing sessions run without checks, enforce lint and type checks with a `PostToolUse` hook and tests with a `Stop` hook |

Two parts of the hooks docs decided things. Because `matcher` filters by tool name, a hook set on `Edit|Write` doesn't run for Bash edits. And when a `PreToolUse` hook exits with code 2, the tool call doesn't run and the hook's message goes back to the agent. The first is why 57% Bash edits was a problem. The second is what made a guard possible.

## Where I had doubts

### Can a regex read shell commands?

The guard reads the Bash command string with regular expressions to find file writes and commit messages. A regex can't fully parse shell syntax, so it can be wrong in two directions: it can miss something it should block, or it can block a harmless command. So from the start I set one rule: if the guard can't tell for sure, it doesn't block. I also decided to cover both directions with test cases.

## Implementation

### Three hooks

I added three entries under `hooks` in `.claude/settings.json`.

```json
{
  "hooks": {
    "PreToolUse": [
      { "matcher": "Bash",
        "hooks": [{ "type": "command", "command": "node \"$CLAUDE_PROJECT_DIR/.claude/scripts/guard.mjs\" || exit 2" }] }
    ],
    "PostToolUse": [
      { "matcher": "Edit|Write|MultiEdit",
        "hooks": [{ "type": "command", "command": "\"$CLAUDE_PROJECT_DIR/scripts/fast-check.sh\"", "timeout": 60 }] }
    ],
    "Stop": [
      { "hooks": [{ "type": "command", "command": "\"$CLAUDE_PROJECT_DIR/scripts/verify.sh\"", "timeout": 300 }] }
    ]
  }
}
```

- Guard (`PreToolUse`, Bash): if a command breaks a rule, it prints the reason and fails. `|| exit 2` turns that failure into "block this call."
- Edit hook (`PostToolUse`, Edit/Write): runs `eslint --max-warnings=0` on the file that was just changed. A single warning counts as a failure.
- Stop hook (`Stop`): runs lint and formatting on changed files, plus the script tests.

### Guard: file writes through Bash

The guard looks for three shapes: a Python heredoc that writes a file, `sed -i` or `perl -i`, and shell redirects (`>`, `>>`, `tee`). Writes to temp folders (`/tmp`, the scratchpad) or to a working folder that git ignores are allowed. A target that starts with a quote or `$` can't be resolved without running the command, so it isn't blocked. That follows the rule above.

When it blocks, it returns the reason along with what to do instead. The agent gets this message and tries again with Edit/Write.

> Edit project files with the Edit or Write tool, not a shell redirect (…). The user reviews the diff and scripts/fast-check.sh lints it.

There are two reasons. A Bash edit skips the edit hook, and it shows the person a hard-to-read script instead of a diff.

### What actually got blocked

Once it was in place, these are the kinds of commands the guard blocked during real work:

- `git commit -n`, which skips the hooks
- Commit messages in the wrong format, and commits using an issue key different from the branch's key
- A Python heredoc trying to edit CLAUDE.md
- A shell redirect trying to write a project file
- Reading a secrets file

Before, when the agent broke a rule, I responded by rewriting my rules and skills. I made them clearer, moved them higher up and added examples. Now, instead of rewriting them, I look first for a check that blocks the mistake.

## Verification

### Testing both directions

The guard tests started at 12. I included both commands that should be blocked and commands that shouldn't. For example, a `>` inside a heredoc body or a commit message isn't a file write. Each time I found a false positive, I added a test first, and by 2026-12-02 there were 22. The project's whole script test suite went from 51 to 109.

The false positives I found:

- It read a `-n` belonging to another command on the same line as `git commit -n`.
- It read a different heredoc in the same command as the commit message.
- It applied this project's commit rules to commits in another repository (the harness plugin repo). I changed it to check against the repository and branch the commit actually goes to.

### Measuring again the same day

On the evening I added the hooks, I measured again over the last 28 days.

| Metric | Part 1 baseline (60 days) | Remeasured (28 days) |
|---|---|---|
| File edits done through Bash | 57% | 41% |
| Sessions that ended with no check after the last edit | 100% | 80% (4 of 5) |

This drop is not the effect of the hooks. Almost all of the 28-day window is from before the hooks were added, and the different time range means a different mix of sessions. As planned in part 1, I'll measure the effect of the hooks with the same script four weeks later.

## What's left

- A regex guard still has holes. It missed shapes like `2>&1 -n`. How I found and closed that hole is for part 6.
- Writes whose target can't be resolved without running the command (`> "$FILE"`) are not blocked on purpose. Those writes get past the guard.
- The stop hook runs checks when the session ends, but it doesn't replace a person opening the app and checking it.

The next part covers the local workers I started once these checks were in place: a manager agent hands work to workers, and the workers' results go through the same checks.
