---
title: Building a Simple MCP Server with the TypeScript SDK
slug: make-simple-mcp
description: "How I built a simple MCP server that lets AI read my blog posts: reading posts without a database and limiting requests with a fixed window."
category: ai
tags:
  - mcp
  - nodejs
  - typescript
  - github-actions
status: published
lang: en
linkedin: false
translated_from: ko
ai_assisted: true
audience: Developers who know JS/TS but are building an MCP server for the first time
search_intent: I want to know how problems that came up while building a blog and its MCP server were solved
created_at: 2026-11-28
reviewed_at: 2026-11-30
reviewed_by: cheyoon
review_notes: 작성자 번역 승인
published_at: 2026-11-30
updated_at:
disclosure:
cover:
  src: ../../../assets/posts/make-simple-mcp/cover.jpeg
  alt: "Diagram of a structure where an MCP box in the middle is connected by lines to an AI Agent box on the left and a GitHub box on the right"
---

I used the TypeScript SDK to build an MCP server that lets AI find and read the public posts on my blog. It has no database. Instead, it reads the `posts.json` file that the blog publishes, and it limits the number of requests with a fixed window.

## Background

When I first started building my blog, I wanted to practice backend development, so I chose Go. I had two reasons. A friend introduced me to Go, and it was simply a way to practice and understand pointers, which I was learning at school at the time, by actually using them.
When I rebuilt the blog, I dropped the database. I also wanted to focus on understanding how to build MCP tools, so it felt natural to stop using Go, which I wasn't familiar with.

You can read how I built the blog in [my earlier post](/en/post/why-astro/).

### What is MCP?

The official documentation describes MCP (Model Context Protocol) as an open-source standard for connecting AI applications to external systems ([MCP introduction](https://modelcontextprotocol.io/docs/getting-started/intro)). For this post, you only need to know the terms below.

| Term | Meaning | Example in this post |
|---|---|---|
| Host | The AI application that a person uses | AI code editors and IDEs, AI agent tools |
| Client | The part inside the host that handles the connection to one server | The part inside Claude Code that handles the connection to the public server |
| Server | A program that provides information and features to clients | The blog MCP server I built |
| Tool | A function that an AI application can call | For example, `list_posts`, `get_post`, `search_posts` |

I also used two ways to connect: stdio, where processes on the same computer talk to each other, and Streamable HTTP, which connects to a remote server over HTTP.

## Goals

- Manage two things in one repository: a personal helper that runs locally (planned, and separate from the writing server) and the blog's public MCP server.
- Guide other people so that when they connect my MCP server to their own AI agent, it can find and read my blog posts.

The second goal is what I designed the public server for.

## Process

There are two MCP servers related to the blog, and they have different roles.

| | Writing server | Public server |
|---|---|---|
| Who uses it | Me | Blog readers |
| Where it runs | My computer (stdio) | The internet (Streamable HTTP) |
| Code | [`mcp/` in the blog repository](https://github.com/JCheyoon/JCheyoon.github.io/tree/master/mcp) | [`cheyoon-mcp` repository](https://github.com/JCheyoon/cheyoon-mcp) |
| What it does | Creates draft and translation files, checks posts | Lists, returns, and searches posts |

For the public server, I first connected it to Claude Code on my computer to test it. Then I deployed it to a free web service on Render. You can find out how to connect on the [About page](/en/about/).

## Where I got stuck

### How can it read my posts without a database?

This part confused me at first. In my head, "storing and reading data = database," so I thought the server needed a database to show my posts. The answer, as I came to understand it, was to **read a single file instead of a database**.

GitHub Actions automatically runs the tasks you've set up when certain things happen in a repository. My blog's config file (`.github/workflows/site.yml`) only runs checks on a PR. When changes are merged into `master`, it runs the checks, builds the site, and deploys it.

During the build, it collects only the published posts and creates a `/data/posts.json` file. For each post, this file includes the title, description, URL, tags, and Markdown body. It's a public file that goes to GitHub Pages like the other pages on the site. In other words, you can open it in a web browser too.

What's easy to get confused about here is that **the job of GitHub Actions ends at deployment**. The MCP server doesn't access Actions or the repository, and Actions doesn't tell the MCP server, "There's a new post!" either. The MCP server just fetches the public `posts.json` over HTTPS. Once it fetches the content, it keeps it in the server's memory. For 5 minutes, it responds with that content without downloading the file again. So when I only publish a new post, I don't need to redeploy the MCP server, but the new post may show up a little late. If it can't fetch the file again after those 5 minutes, it responds with the content it saved earlier.

In short, the original posts are in git and the server only reads them, so it doesn't need a database.

### Rate limiting

I understood that rate limiting means setting how many API calls can be made within a certain time. But I had never done it before, so for the actual setup, I followed the approach that AI decided on.

The approach is a **fixed window**. It counts requests for 1 minute, and after 1 minute, it starts again from 0. The 24-hour limit works the same way.

The windows don't start at second 0 of each clock minute. A new window starts at the time of the first request that arrives after the previous window has ended.

| Applies to | Limit | Why this limit |
|---|---|---|
| One IP | 30 per minute | A judgment call, not a measurement. I estimated that one question sends 5–6 requests |
| One Anthropic IP | 60 per minute | People using Claude connectors share Anthropic's IPs ([Anthropic IP ranges](https://platform.claude.com/docs/en/api/ip-addresses)) |
| Whole server | 100 per minute | A judgment call, not a measurement |
| Whole server | 3,000 per 24 hours | Takes into account the 5 GB of monthly bandwidth included in Render Hobby ([Render pricing](https://render.com/pricing)) |

### Why a fixed window?

I looked through the code again before publishing this post. A fixed window only needs to remember the counts and when each window started, so it's easy to build and understand. The downside is that around the point where one window changes to the next, up to twice the limit can get through in a short time. Other options include a sliding window, which looks at the number of requests in the most recent period of time, and a token bucket, which allows bursts of requests up to the number of tokens saved up. Still, for the current scale of one small read-only server, I decided the boundary problem was acceptable.

## Results

| Goal | Status |
|---|---|
| Readers' AI can find and read blog posts | I deployed the public server and confirmed that it works |
| Manage the personal helper and the public server in one repository | The public server is in `cheyoon-mcp`, and the personal helper is planned |

There are also some remaining limitations.

- The counts are only stored in memory, so they start over when the server restarts or wakes up after going to sleep.
- Someone with many IPs can use up the whole-server limit and block everyone.
- Requests are identified by IP, so people who use the same IP share a limit.
- Search only finds text that appears exactly as typed.

## Looking back

This time, the original posts were already in Git and the server only needed to read them, so the build output (posts.json) was enough instead of a database. A database isn't something you need by default. You choose it based on how you use your data.

In the future, I think I'd use a database when data is often written, updated and many people access it at the same time, or when I need accurate counts and totals. On the other hand, for data like a personal blog, where posts aren't published often, the work is mostly reading, and the scale is small, I'd first consider going without a database for the time being, so that I don't make operations more complex.

What I regret most about this project is that I left the rate limiting rules and numbers up to AI's judgment. The number of requests per question and the total traffic limit came from assumptions, not actual measurements. So if I get a chance to work with this in a real project later, I'd like to collect operating data first, and then check the numbers again based on how agents make calls and how much bandwidth is used.

Before building it, I had only an abstract understanding of MCP as something like "a standard that lets AI call external features." After building it myself, I found that it was important to understand what the host, client, and server each do, and how the ways of connecting differ.
