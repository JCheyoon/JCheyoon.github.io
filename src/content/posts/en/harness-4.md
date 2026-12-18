---
title: "Building a Harness: Catching Wrong Screens When Tests Pass"
slug: harness-4
description: UI tests passed, but screens still overlapped and buttons still hid behind the keyboard. This post covers a frame sheet built from a screen recording, a rule against talking about a screen before opening the sheets, a typed-text check and persona explorers, plus the time a screen the manager said it had checked was wrong.
category: ai
tags:
  - ai
  - harness
  - claude-code
  - maestro
status: published
lang: en
translated_from: ko
ai_assisted: true
audience: Developers who can't trust a mobile screen built by a coding agent just because the tests pass, and want a way to check the screen itself
search_intent: I want to know how to catch overlapping screens and buttons hidden by the keyboard, which survive passing UI tests, by recording an emulator and keeping the recording as evidence
created_at: 2026-12-18
reviewed_at: 2026-12-18
reviewed_by: cheyoon
review_notes: "8개 항목 점검 통과. 표현집에 없던 3개(눈으로 찾았다, 확인했다는 보고에 섞여 나오다, 마지막에 사람이 보는 것)는 작성자가 고른 표현으로 반영한 뒤 작성자 승인."
published_at: 2026-12-18
updated_at:
disclosure:
series: Building a Claude Code Harness
series_order: 4
linkedin: false
---

The runner in [part 3](/en/post/harness-3/) tells me whether the code a worker hands back passed the checks. It can't tell me whether the screen is right. This post is about what I built to narrow that gap: a frame sheet made from an emulator recording, a rule against talking about a screen before opening the sheets, a check that typed text shows up on screen, and explorers that play personas. I also cover the time a screen the manager said it had checked was wrong.

## Requirements

For checking screens, I needed this:

- Keep the problems that survive passing tests, such as overlapping elements or a button hidden by the keyboard, as evidence I can see.
- The evidence has to be small enough for a person to scan in one pass.
- Run on an emulator, not on a real phone.
- "Checked" can only be said after the evidence has been opened.

## Where I had doubts

### If the tests pass, is the screen right?

My app was checked with Maestro flows. But a passing flow only means the assertions I wrote in the flow held. An assertion can't see a hidden input or overlapping text.

For about 0.4 seconds after I typed the 6-digit verification code, the title and the description overlapped the code boxes. When verification succeeded, the email value was cleared, the code form disappeared, and only the title dropped to the center. This only shows up in the middle of a screen transition, so an assertion that checks the final screen never sees it. I found it by looking at the screen. I didn't like that my tests could barely catch layout problems like this, so I asked for a better way to check the app.

## Implementation

### The frame sheet

From a screen recording, it takes a frame every 0.2 seconds and saves only the frames that differ from the one before, named by time (`frames/t8.39.png`). It then tiles the saved frames, with time labels, into one image (`sheet-1.png`, and `sheet-2.png` and so on when it's long). Even a long flow fits on a few sheets, and for a doubtful frame I open the full-size file by its time name. A run that couldn't produce a sheet counts as failed, so nothing passes without evidence.

### The rule on saying "checked"

I wrote this into the screen-check skill:

- A flow's PASS means the assertions held. It doesn't mean the screen is right.
- Before saying anything about how a screen looks, open every sheet of that run. Look for whether the focused input and the button the user needs are visible, whether text overlaps (including mid-transition), and whether anything sits under a system bar or off screen.
- Report a layout problem you saw, with its frame time, even if the flow passed and my change didn't cause it. Never change a flow to hide a problem.
- Also say which screens and themes were not checked.

### The typed-text check

Before Maestro starts, a script reads the flow files. For every `inputText: X`, there must be a step before the next `inputText` that checks X on screen (`text: X`, `assertVisible: X`, or an `id:` that contains X). If there isn't, the flow doesn't run. I added this check on December 9. I had found, on a real phone, that typing into an input field garbled the letters, and the flow that went through that input was still passing. The check is there so a flow can't pass when letters are missing. A value that isn't visible on screen, such as a password, is skipped with a comment that gives the reason (`# input-check: skip — <reason>`).

### Persona explorers

A flow only checks a path someone wrote down. I built explorers to look at places no one wrote a flow for. An explorer runs on the local model and can use only one tool (`explore.mjs`), which reads the screen and taps or types into one element. I blocked every other command with a permission file. If an element is named like something that deletes, pays or leaves, such as delete, pay or exit, the explorer doesn't tap it and records an `ask` instead.

Each explorer plays one persona.

| Persona | What it does |
|---|---|
| first-timer | Skips instructions and taps whatever catches its eye, in no particular order |
| impatient | Taps again before the screen reacts, goes back during loading, or sends the app to the background |
| odd-input | Types edge values: empty, one character, 200 characters, spaces, `<script>` |
| small-offline | Looks for things cut off or hidden on a small screen with the network down |

What an explorer reports is a lead, not a result. I replay the reported steps twice on a fresh app, and I count it as a bug only when both runs show the same screen.

## Verification

### A screen the manager said it had checked

On December 2, this happened. The bottom-button layout the manager built itself, which I mentioned in part 3, pinned the button right above the keyboard. It built the layout on `KeyboardAvoidingView` and handed it to three workers as a contract, but the offset for the header height that the root layout draws was missing. The manager looked only at the tests and the checks and reported it as done, and on the device the next button dropped below the keyboard and was hidden.

One question from me fixed it. There was only one question per screen, so I asked, "Can't we just put the button below the form?" and once it was changed that way, the hidden button went away. The manager never offered that simple alternative. I asked why this happened and had it write a proposal that lists the gaps in cystack. These were the main items:

- Nobody reviews the manager's design. A brief has only a contract, and a worker has no way to question the design.
- Code that changes a screen is merged on a diff review alone. A screen-check skill exists, but no step forces anyone to call it.
- The project's rules were blocking the manager from checking on a device, and the manager used that rule as the reason to put the check off.
- The dev server didn't pick up file changes. The manager looked at the old screen and concluded the fix had no effect.

The runner now stops the first one with a check: a brief without at least one line on a simpler alternative is rejected. The second led to a commit gate that blocks screen-code changes when there's no sheet taken afterward or no recorded reason for skipping. For the third, I narrowed the project's rule to allow checks on an emulator only, and for the fourth, I fixed the setting so the dev server picks up file changes.

On December 3, I turned on the emulator and checked with my own eyes before the build. The sheets and the rules reduce the chance that a hidden screen gets through under a "checked" report, but they can't replace a person doing the final look.

### The explorer's first trial

In the first trial, some of what the explorer reported was wrong. It missed a validation message, and it logged a tap that hit the keyboard as a problem. It walked past an overlap that was easy to see. So I don't treat an explorer's report as a result. I confirm it with the sheets and a replay.

## What's left

- Nothing in code stops someone from saying "checked" without opening the sheets. That depends on a sentence in the skill.
- An explorer can report something wrong and miss an overlap. Replaying twice filters out wrong reports, but it can't bring back a problem the explorer missed.
- The typed-text check only sees whether the letters appear on screen. Whether they appear in the right place is something I have to look at on the sheet.

The next part is about moving this harness into one plugin, because I didn't like having the rules and skills scattered across projects.
