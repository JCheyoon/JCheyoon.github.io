# Project Guide

## 먼저 읽을 것

- 무엇을, 어떤 순서로 만드는지는 [docs/SPEC.md](docs/SPEC.md)와 [docs/ROADMAP.md](docs/ROADMAP.md)가 기준이다. 범위·브랜치·PR 규칙은 `.claude/rules/project-scope.md`에 있다.
- 사이트는 저장소 루트의 Astro 정적 사이트다.
- 글은 draft → reviewed → published를 거친다. 초안·번역 파일은 직접 만들지 않고 블로그 MCP 서버(`cheyoon-blog`, `mcp/`, 연결은 `.mcp.json`)의 도구로 만든다.
- `master` merge가 곧 배포다.
- 현재 로드맵 단계에 없는 기능은 넣지 않는다.

## 검증

- 이 저장소에는 테스트 프레임워크가 없다. 검증 수단은 `npm run verify`(콘텐츠 검사, MCP·LinkedIn 테스트, `astro check`, 두 종류 빌드, HTML 검사)다.
- 검사를 추가할 때는 규칙을 어긴 샘플로 실패하는지, 정상일 때 통과하는지 본다.
- 버그 재현 수단은 검사 실패, 샘플 글, 빌드 결과물의 특정 HTML이다. 리팩터링 뒤에는 빌드 결과물이 의도한 만큼만 달라졌는지 본다.

## 명령

- `npm run dev`: draft 글도 보인다. dev 서버는 하나만 뜬다. 이미 떠 있으면 주소만 출력하고 끝나므로 `npx astro dev status|stop|logs`로 다룬다.
- `npm run verify`: 전체 검증. 단계와 실패 대응은 `verify-site` 스킬.
- `npm run build` / `npm run preview`: published 글만 들어간다.
- 검색(Pagefind)은 dev 서버에서 동작하지 않는다(색인은 빌드 결과물에만 있다). 확인: `npm run build:drafts` 뒤 `INCLUDE_DRAFTS=true npx astro preview`
- 로컬에서는 `ASTRO_TELEMETRY_DISABLED=1`을 붙인다(CI에는 설정되어 있다).

## 버전

- 의존성 버전은 `package.json`에 정확히 고정한다(`^` 없이).
- Node 버전은 `.nvmrc`, `package.json`의 `engines`, CI(`node-version-file: .nvmrc`)가 같은 값을 쓴다. 올릴 때는 같은 커밋에서 함께 바꾼다.

## 함정

- `src/pages/[...lang]/` 아래 파일 하나가 한국어(`/...`)와 영어(`/en/...`) 페이지를 함께 만든다(D11). 여기에 정적 이름 하나짜리 라우트(예: `[...lang]/archive.astro`)를 두면 홈 라우트(lang="archive")와 겹쳐 빌드가 실패한다. 그런 페이지는 `pages/x.astro`와 `pages/en/x.astro`가 같은 컴포넌트를 쓰게 한다(`ArchivePage.astro`).
- `template-check`로 시작하는 글은 템플릿 검증용 샘플이다. 항상 `status: draft`로 둔다(check-content가 확인한다).
- 주소는 끝 슬래시를 붙인다(D5): `/post/slug/`.
- `src/lib/content-rules.ts`는 사이트, 검사 스크립트, MCP 서버가 함께 쓰는 글 스키마·규칙의 단일 소스다. Node가 직접 실행하므로 상대 경로 import에 `.ts`를 붙인다.
