---
title: "Building a Harness: Lint Instead of Rules"
slug: harness-5
description: The agent read the rule. It just didn't always follow it. Bottom margins each screen wrote on its own, temp console.logs that piled up during debugging, manual memoization that stayed even with the compiler on — for every mistake I built a lint rule or a hook, and a review found the new hole (2>&1 -n) that the more precise guard opened, and I closed it with a test.
category: ai
tags:
  - ai
  - harness
  - claude-code
  - eslint
status: published
lang: en
translated_from: ko
ai_assisted: true
audience: Developers who hand rule files to coding agents, keep seeing the same mistakes, and want to block them with lint rules or hooks instead of writing more rules
search_intent: I want to know how to turn the rules an agent keeps breaking into lint rules or hooks, and how to find and close the holes in those checks themselves
created_at: 2027-01-01
reviewed_at: 2027-01-01
reviewed_by: cheyoon
review_notes: "번역본 8개 항목 점검 통과(첫 문단, 사이트 전용 정보, 출처 귀속, 최신성, 중복, title/description, 표시, AI 표현). 표현집 표현 2건 사용('The agent read the rule. It just didn't always follow it.', false positive). 후보 표현('kept leaking', 'Like a ratchet strap…')은 후보 그대로 최종본에 남음. 작성자 승인."
published_at: 2027-01-01
updated_at:
disclosure:
series: Building a Claude Code Harness
series_order: 5
linkedin: false
---

In part 2, I used the measured numbers to build a guard and hooks, but the rule sentences kept leaking. The rule "use the token values in styles, not hard-coded values" was read, yet the agent put in hard-coded values several times, and the button on the login screen barely cleared the app bar. This post covers the lint rules and hooks I built for every leaking rule sentence, plus the holes in the checks themselves. A review found the new hole the more precise guard opened, and I confirmed the fixed guard by replaying 4,805 real commands.

## Requirements

The principle stayed the same: mistakes get blocked by checks, not by rule files. The checks came in two layers:

- Checks that live in the code: ESLint rules. The agent and the linter see the same rules.
- Checks that run before execution: the ratchet (it catches only additions) and the Stop hook.

The bar for done matched part 2: "Does code that breaks the rules actually get caught, and does correct code get left alone?" So every time I found a false positive, I added a test first.

## The mistakes I moved into lint rules

The repeated mistakes, and what I built to block them:

| Mistake | Rule |
|---|---|
| Hard-coded values (colors, numbers) in styles instead of tokens | Raw colors, numbers, fontWeight, and style numbers must use `$` tokens. Only flex takes a bare number |
| A different bottom margin on every screen | No reading `useSafeAreaInsets().bottom` directly → one shared hook |
| 15 temp `console.log`s left over from debugging | no-console. Only warn, error and info are allowed |
| lucide icons invisible in dark mode | No drawing icons directly → `<Icon icon={Bell} color="$token" />` |
| Old colors staying after a theme change | No `useTheme().val`. On native it doesn't subscribe to theme changes |
| Whole-screen subscriptions causing needless re-renders | No whole-store subscriptions → pass selectors instead |
| Tests inside app/ breaking the app bundle | No tests inside app/ → put them in `__tests__/` at the same path |
| The agent answering in English | A Stop hook checks the Korean in the last reply |

### Bottom margins in one place only

On the login screen, the button barely cleared the app bar. I turned "block it from happening again" into an issue and made one shared hook (`useBottomInset`) the only place that computes the bottom margin. Tab screens already clear the navigation bar and overlays use a different value, so the hook has two variants: one for screens and one for overlays. When a screen reads `useSafeAreaInsets().bottom` directly, the lint rule (no-raw-bottom-inset) catches it.

Scrolling works the same way. ScrollView, FlatList and FlashList can't be used directly. Only shared components that pad the content ends (tab bar, system navigation bar) — ScreenScrollView and the like — can.

### Deleting manual memoization; ratchet.mjs blocks new ones

This app had React Compiler on (`experiments.reactCompiler` in `app.json`). The compiler memoizes components, values and callbacks automatically, but manual memoization was still sitting there. In a separate issue I removed every manual `useCallback`, `useMemo` and `memo` from `app/`, `components/`, `hooks/`, `lib/` and `store/`. A review agent compiled the 45 changed files with the compiler itself and confirmed that every removed value is cached with the same or narrower dependencies.

There was one exception. Row components inside `.map()` kept their memo. Here is the compile behavior the review agent confirmed: the compiler caches the whole mapped array as one block, so when one dependency of that block changes, every row re-runs. A row's memo skips only the rows that didn't change. That is a person doing what the compiler can't. The rule itself covers this exception: there must be a comment directly above the `memo(` line that mentions "React Compiler" and ".map()", and the ratchet sees that comment line and lets it pass.

The ratchet (`ratchet.mjs`) blocks newly added ones. It only catches patterns that grew after the base commit — new `useEffect`s, `forwardRef`s, numeric zIndex, new manual memoization. Old code doesn't get fixed all at once; only new code has to follow the rules. Like a ratchet strap, it can only tighten, never loosen.

I ran the review agent three times, and the verdict moved from BLOCK to WARN. The holes the review found: a move that wasn't done with git mv makes every pattern in the new file count as "added" — so the block message now says "Only moving a file? git mv it before editing." Object-shaped style props aren't covered by the selectors. And there are no fixtures showing that each rule fails.

## The guard's hole: `2>&1 -n`

This is the hole written under part 2's remaining problems.

The old guard read a ` -n` anywhere in a command as `git commit -n`. That produced false positives: `git commit … 2>&1 | tail -n 3`, where `tail -n 3` got read as a commit option. Part 2 fixed it to read only the arguments of the commit call. But the new parser ended the argument list at any `&` — including the `&` inside `2>&1`, `&>`, and `>&`. So in `git commit -m "…" 2>&1 -n`, the shell passes `-n` straight to commit (the hooks get skipped), but the guard only reads `-m`, `""`, and `2>`, and never sees `-n`. The old guard had blocked this command. **The more precise check opened a new hole.**

The review agent found it by walking through the scenario. The fix started with a test:

```js
blocked('git commit -m "FE-123: …" 2>&1 -n')
blocked('git commit -m "FE-123: …" &>/dev/null -n')
blocked('git commit -m "FE-123: …" >&2 -n')
blocked('git commit -m "FE-123: …" >| out.log -n')
blocked('git push origin feature/FE-123-x 2>&1 -f')
ok('git commit -m "FE-123: …" 2>&1 | tail -n 3')
```

Then I fixed the parser to read arguments per subcommand (`gitSubcommandArgs`). The `2>&1 -f` hole on the push side had the same shape.

### When the gate read a move as an add

I moved a user-decision line and its test to another file — just a move — and the gate caught it as "new decision added, test deleted". The fix: a decision tag that was in the base commit passes, and test counts compare by total. The first attempt was rejected by the auto-approval classifier as "weakening supervision", and it went in after user approval. While reverting, I missed one line and briefly called a function that wasn't defined yet — there was no test covering that path, so nothing caught it. I added a path test.

## Verification: replaying 4,805 commands

To check whether the fixed guard behaves like the old one, I ran both guards side by side over 4,805 real Bash commands since 2026-12-01.

| Result | Count |
|---|---|
| Both pass | 4,692 |
| Both block | 56 |
| Newly pass | 12 — all old-guard false positives |
| Newly block | 45 — all real project file writes |

The old guard's errors also showed up in older records. Of 60 file-write blocks, 12 were false positives, and 7 of the 12 `sed -i` edits to project files went through.

The stop check had the same waste: of 142 runs, 100 came after only non-code files had changed, and all passed. Now it skips when the code is the same.

The harness's own tests had a hole too. The `npm test` glob missed subfolder tests (17 → 27 after the fix → 33 in the end).

And one block message. After `cat … >` got blocked, the same file was put back with `cp` in a temp folder 8 seconds later (the only such case found among 61 real blocks), so the message now ends with "Do not make the same change with another command." If it's blocked, don't work around it.

## What's left

- It can't catch negatives or string shapes. `top={-4}` is a UnaryExpression, not a Literal; `zIndex="2"` is a string; and `useEffect (` with a space slips past. No code in the repo uses these shapes right now.
- Object-shaped style props aren't covered by no-restricted-syntax selectors (the review found this).
- The ratchet only counts additions, so violations in old code stay until someone fixes them. That's the intended behavior, but I note it here.

The next part covers applying these checks to performance. The baseline numbers and the remeasurement four weeks later get their own post after that.