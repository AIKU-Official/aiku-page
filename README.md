<div align="center">

<img src="public/assets/aiku-logo-green.png" alt="AIKU" width="180" />

# AIKU 공식 홈페이지

고려대학교 딥러닝 학회 **AIKU**의 공식 홈페이지입니다.<br />
학회를 소개하는 공개 사이트이자, 학회원이 쓰는 Dashboard이고, 운영진이 학회를 꾸리는 도구입니다.

**[aiku.kr](https://aiku.kr)**

![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Postgres-3FCF8E?logo=supabase&logoColor=white)
![Cloudflare R2](https://img.shields.io/badge/Cloudflare-R2-F38020?logo=cloudflare&logoColor=white)
![Vercel](https://img.shields.io/badge/Vercel-deployed-000000?logo=vercel&logoColor=white)

<img src="docs/screenshots/home.png" alt="AIKU 홈페이지 첫 화면" width="100%" />

</div>

## 무엇을 할 수 있나요

| | |
| --- | --- |
| **공개 사이트** | 소개, 활동, 커리큘럼, 시즌별 프로젝트, 역대 AIKUTHON, Members, 모집 안내(Contact). 모집 기간에는 홈과 Contact에 모집 카드가 뜹니다. |
| **프로젝트 아카이브** | 2023년부터의 프로젝트를 시즌별로 모았습니다. 시즌, 수상(1·2·3등), 태그로 걸러 보고, 카드를 누르면 본문이 펼쳐집니다. 발표자료는 PDF로 받습니다. |
| **AIKUTHON** | 역대 대회의 과제, 평가 방식, 주최·주관·후원, 운영진, 수상 팀. 한 상을 여러 팀이 받았으면 `\|`로 나란히 보입니다. |
| **Members** | 0기부터 지금까지의 명단입니다. 이름·학과·직책으로 찾고(초성 검색), 등급(주니어·시니어·OB)과 기수로 좁힙니다. |
| **Dashboard** | 로그인한 학회원의 공간(`/dashboard`). 시즌의 일정, DeepIntoDeep·Seminar·Momentum(주니어·시니어) 세션 페이지, 발표 올리기, 발표마다 리뷰 쓰기(몇 초마다 자동 저장), 내 출석과 활동 점수. |
| **회원 로그인과 프로필** | AIKU 아이디, Google, GitHub로 로그인하고 이름·기수·학번으로 본인을 확인합니다. 어느 방법으로 들어와도 같은 회원입니다. 프로필은 본인이 쓰고 공개 여부를 정하며, 참여한 프로젝트와 AIKUTHON은 자동으로 붙습니다. |
| **관리자 페이지** | 회장단이 모든 표를 한 화면에서 고칩니다(`/admin`). 저장할 때마다 행 단위로 기록되고 한 번에 되돌릴 수 있습니다. |
| **`aiku` 명령과 MCP** | 운영 업무를 터미널의 `aiku` 명령이나 Claude 같은 AI 에이전트로 합니다. "7기 전원 활동 점수 -1"처럼 여러 사람, 여러 회차를 한 줄로 바꾸고, 저장 전에 무엇이 바뀌는지 먼저 보여 줍니다. |

## 화면

| 프로젝트 목록 | 프로젝트 본문 |
| --- | --- |
| <img src="docs/screenshots/projects.png" alt="시즌·수상·태그 필터가 있는 프로젝트 목록" /> | <img src="docs/screenshots/project-detail.png" alt="카드에서 열린 프로젝트 본문" /> |

| Members | 커리큘럼 |
| --- | --- |
| <img src="docs/screenshots/members.png" alt="등급과 기수로 걸러 보는 회원 명단" /> | <img src="docs/screenshots/curriculum.png" alt="2-Track 커리큘럼" /> |

<img src="docs/screenshots/aikuthon.png" alt="HAIKUTHON의 주최·주관·후원과 수상 팀" width="100%" />

## 기술 구성

| 영역 | 사용 기술 |
| --- | --- |
| 웹 | Next.js 16 (App Router, TypeScript), React 19, Tailwind CSS v4 |
| 데이터 | Supabase (Postgres, Auth). 공개 페이지는 한 시간마다, 저장하면 그 즉시 다시 만들어집니다(ISR). |
| 파일 | Cloudflare R2 (`files.aiku.kr`). 이미지와 발표 PDF는 R2에, DB에는 파일 키만 둡니다. |
| 운영 도구 | `tools/aiku-cli` (`@aiku/core` 연산 카탈로그, Rust로 만든 `aiku` 명령), `tools/aiku-mcp` (MCP 서버, `mcp.aiku.kr`) |
| 배포 | Vercel (`main`에 푸시하면 자동 배포), GitHub Actions (CI, 매일 밤 파일 정리, 매주 백업) |
| 테스트 | Vitest (단위), pgTAP (DB 함수), Playwright (E2E) |

## 로컬에서 실행하기

필요한 것: Node.js 24, pnpm, Docker Desktop(로컬 Supabase용). 클라우드 계정 없이도 전부 로컬에서 실행할 수 있습니다.

```bash
git submodule update --init   # tools/aiku-cli, tools/aiku-mcp
pnpm install
pnpm db:start                 # 로컬 Supabase 실행 (처음엔 이미지 내려받느라 몇 분 걸림)
cp .env.example .env.local    # 아래 설명대로 값 채우기
pnpm db:reset                 # 마이그레이션과 예시 데이터(supabase/seed.sql) 적용 (DB 초기화)
pnpm dev                      # http://localhost:3000
```

`.env.local` 값은 이렇게 채웁니다. 변수마다 설명은 `.env.example`에 있습니다.

- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`: `pnpm exec supabase status`에 나오는 `API_URL`, `PUBLISHABLE_KEY`, `SECRET_KEY`
- `STORAGE_S3_ACCESS_KEY_ID`, `STORAGE_S3_SECRET_ACCESS_KEY`: 같은 출력의 S3 Access Key, S3 Secret Key (로컬에서는 Supabase 스택이 R2 대신 파일을 받습니다)
- `SESSION_SECRET`, `MEMBER_VERIFICATION_SECRET`: `openssl rand -base64 48`로 만든 값
- `CRON_SECRET`: `openssl rand -hex 24`로 만든 값
- `AIKU_AGENT_DB_URL`: `aiku` 명령과 MCP가 쓰는 게이트웨이(`/api/ops`)를 로컬에서 시험할 때만. `pnpm db:agent:local`이 만들어 줍니다.

### 자주 쓰는 명령어

| 명령어 | 설명 |
| --- | --- |
| `pnpm dev` | 개발 서버 |
| `pnpm build` / `pnpm start` | 프로덕션 빌드 / 실행 |
| `pnpm lint` / `pnpm typecheck` / `pnpm test` | 린트 / 타입 검사 / 단위 테스트 |
| `pnpm db:test` | DB 함수 테스트 (pgTAP, `supabase/tests`) |
| `pnpm test:e2e` | Playwright 스모크 테스트 (`pnpm build` 후, 로컬 DB와 데이터가 있어야 함) |
| `pnpm db:start` / `pnpm db:stop` | 로컬 Supabase 켜기 / 끄기 (Studio: http://127.0.0.1:54323) |
| `pnpm db:reset` | 로컬 DB를 마이그레이션 기준으로 초기화하고 예시 데이터(`supabase/seed.sql`, 로컬 전용)를 넣기 |
| `pnpm db:types` / `pnpm db:types:ops` | DB 스키마에서 사이트의 타입 / `@aiku/core`의 `ops` 함수 타입 재생성 |
| `pnpm db:agent:local` | 로컬 `aiku_agent` 역할의 비밀번호를 정해 `.env.agent.local`에 적기 |
| `pnpm storage:gc [--apply]` | 어디에서도 쓰지 않는 업로드 파일 찾기 / 지우기 (운영에서는 매일 밤 자동) |

## 폴더 구조

```text
src/
  app/(public)/        공개 페이지 (about, activities, projects, aikuthon, members, contact, privacy)
                       와 로그인한 회원의 페이지 (dashboard, profile)
  app/(admin)/         로그인, 관리자 페이지, aiku 명령 연결(/cli), MCP 로그인 동의(/oauth)
  app/api/             ops 게이트웨이, OAuth 토큰, 리뷰 자동 저장, 페이지 재생성, keepalive cron
  actions/             Server Actions (콘텐츠 저장, 회원 확인과 계정 연결, 프로필, 발표, 업로드)
  components/          화면 컴포넌트 (layout, home, projects, aikuthon, members, studio, profile, admin, ui …)
  lib/                 데이터 조회, 인증과 권한, OAuth, 시즌 규칙, 마크다운, 파일 버킷, 페이지 재생성 목록
  proxy.ts             관리자 세션 없이 /admin에 오면 /login으로 보냄
supabase/migrations/   DB 스키마, 권한(RLS), ops 함수
supabase/tests/        DB 함수 테스트 (pgTAP)
tools/aiku-cli/        submodule: @aiku/core (연산 카탈로그), aiku 명령 (Rust)
tools/aiku-mcp/        submodule: MCP 서버
scripts/               노션·캘린더·리뷰 가져오기, 파일 정리, 공용 Python 도구(aiku_db.py)
.github/workflows/     CI, 파일 정리(매일), 백업(매주)
tests/e2e/             Playwright 스모크 테스트
public/assets/         로고, 파비콘, 배경 이미지
docs/screenshots/      이 문서의 화면 캡처
```

## 데이터 구조

콘텐츠는 모두 Supabase(Postgres)의 표에 정해진 형식으로 들어 있고, 화면 코드에 적어 넣은 내용은 없습니다(학회를 설명하는 소개·활동·커리큘럼 문구만 예외). 모든 것은 **시즌** 단위로 묶입니다: 겨울(1–2월), 1(3–6월), 여름(7–8월), 2(9–12월). 이름은 `26-1`, `26-여름`, `26-2`, `26-겨울`처럼 씁니다.

```text
seasons ──< projects ──< project_members >── members >── generations
        ├─< aikuthons ──< aikuthon_partners (주최·주관·후원), aikuthon_awards ──< aikuthon_award_members
        │              └─< aikuthon_organizers (운영진)
        └─< activity_sessions (학회 일정 전부) ──< attendance >── members
                 └─< session_talks ──< session_talk_speakers, session_talk_files (PDF), session_reviews

members ├── member_profiles      본인이 쓰는 프로필 (공개 여부 선택)
        ├── member_student_ids   본인 확인용 학번 해시 (원문은 저장하지 않음)
        ├── member_accounts      한 회원에 로그인 방법 여러 개
        └── member_positions     기수별 직책 (회장, 부회장, 기술학술부장 …)

recruitments, news               모집 공고, 홈의 소식
admin_change_batches ──< admin_change_log   관리자 페이지와 ops의 모든 저장 기록 (되돌리기용)
```

- **활동 점수·출석·리뷰**는 본인과 관리자만 봅니다. 다른 학회원에게도, 공개 사이트에도 보이지 않습니다.
- **프로그램 세션**(DeepIntoDeep, Seminar, 주니어·시니어 Momentum)은 늘 회차 번호가 있고 `12회`로 부릅니다. OT나 개강총회 같은 모임은 행사로 넣습니다.
- **가져오기 스크립트**(`scripts/`)는 다시 실행해도 중복되지 않게 키로 맞추고, 먼저 무엇이 바뀔지만 보여 줍니다(`--apply`를 붙여야 씀). 원본은 개인정보가 섞여 있어 `data/`에 두고 git에 올리지 않습니다.

```bash
python3 scripts/import-notion-projects.py .env.local            # 무엇이 바뀔지만 확인
python3 scripts/import-notion-projects.py .env.local --apply    # 실제 반영
```

## 권한

권한은 네 단계이고, DB의 `public.member_access_level` 한 곳에서 정합니다.

| 단계 | 누구 | 할 수 있는 것 |
| --- | --- | --- |
| 루트 | `access.roots`에 등록된 회원 | 모든 것. 직책이 바뀌어도 유지됩니다. |
| 회장단 | 최신 기수의 회장·부회장 | 루트 지정을 뺀 모든 것. 사이트 관리자입니다. |
| 기술학술부장 | 최신 기수의 기술학술부장 | 회원 개인 기록(활동 점수, 출석, 리뷰, 프로필, 계정)을 뺀 모든 것. 명단은 읽기만. |
| 학회원 | 명단의 모든 회원 | 자기 기록과 공개 사이트에 나오는 것 |

별도 관리자 계정은 없습니다. 회장단이 회원 계정으로 로그인하면 관리자가 되고, 새 기수의 회장단이 등록되면 이전 회장단의 권한은 저절로 사라집니다.

## 콘텐츠 관리

**관리자 페이지(`/admin`):** 회장단이 계정 메뉴의 `관리자`에서 모든 표를 고칩니다.

- **저장과 되돌리기:** 저장은 한 묶음으로 기록되고, 변경 기록에서 묶음째 되돌릴 수 있습니다.
- **공개 페이지 반영:** 저장하면 바뀐 표에 해당하는 페이지가 바로 다시 만들어집니다. Supabase 대시보드에서 직접 고친 내용은 최대 한 시간 뒤에 반영됩니다.
- **파일:**
  - 발표자료는 PDF만 받습니다. 이미지는 PNG, JPG, WebP, GIF입니다.
  - 파일은 브라우저에서 R2로 바로 올라가고, 어떤 행에서도 쓰지 않는 파일은 하루가 지나면 매일 밤 지워집니다. 그래서 파일 키를 담는 새 열을 만들면 `scripts/storage-gc.ts`의 `referencedPaths`에도 넣어야 합니다.
- **프로젝트 설명과 리뷰**는 노션처럼 쓰는 편집기로 쓰고 마크다운으로 저장됩니다. 노션에서 복사해 붙여넣어도 됩니다.

**코드에서 관리하는 문구:** 소개, 활동, 커리큘럼, Contact 페이지의 설명 문구는 `src/app/(public)/<페이지>/page.tsx`를 고칩니다. 공식 채널 링크와 메뉴는 `src/lib/site.ts`에 있습니다.

## `aiku` 명령과 MCP

학회 운영 업무(명단, 직책, 일정, 출석, 활동 점수, 발표와 발표자료, 프로젝트와 그 파일, 태그, 소식, 모집, 시즌, AIKUTHON, 변경 기록과 되돌리기)는 60개의 **연산**으로 정리되어 있습니다. 연산마다 DB `ops` 스키마에 함수가 하나 있고, 그 함수가 실행하는 회원의 권한을 확인하고 기록을 남깁니다. `aiku` 명령과 MCP 도구는 모두 aiku.kr의 게이트웨이(`/api/ops`)를 거쳐 이 함수를 부릅니다.

```sh
brew install aiku-official/aiku/aiku     # macOS, Linux. Windows는 aiku-cli의 Releases에서
aiku login                               # 브라우저에서 aiku.kr 계정으로 연결
aiku points add --generation 7 --points -1 --title "세미나 무단 불참"
aiku attendance set --season 26-2 --kind 세미나 --numbers 3-4 --members 홍길동,김철수 --status 인정결석 --reason 수업
aiku history undo --batch <id>           # 방금 한 저장을 통째로 되돌리기
```

- **여러 대상을 한 번에:** 회원은 이름 목록(`--members`)이나 `--generation`, `--grade`, `--all`로, 세션은 `--numbers 3-4`처럼 고릅니다. 같은 이름의 회원이 둘이면 `이찬(7)`처럼 기수를 붙이고, 명단에 없는 사람(다른 학교 참가자 등)은 `--guests`에 넣습니다.
- **미리 보고 저장:** 쓰기는 먼저 바뀔 내용을 보여 주고 물은 뒤 저장합니다. 스크립트에서는 `--yes`가 있어야 저장합니다.
- **AI 에이전트:** Claude 같은 MCP 클라이언트에 `https://mcp.aiku.kr/mcp`를 커넥터로 추가하고 aiku.kr 계정으로 로그인하면, 같은 연산을 같은 권한으로 대화로 할 수 있습니다.
- 자세한 사용법은 [aiku-cli](https://github.com/AIKU-Official/aiku-cli)와 [aiku-mcp](https://github.com/AIKU-Official/aiku-mcp) README에 있습니다.

새 연산을 더할 때는 이 저장소에 `ops` 함수(마이그레이션, pgTAP 테스트, `ops_permissions` 테스트 갱신)를, aiku-cli의 `@aiku/core`에 카탈로그 항목을 함께 만듭니다. 도구 저장소를 바꾸면 그 저장소의 `main`에 먼저 올린 뒤 이 저장소의 submodule 포인터를 올립니다.

## 배포

> 계정은 개인 계정이 아니라 **AIKU 공식 계정**(GitHub org 등록 메일 `ku.deepintodeep@gmail.com`)으로 만들어야 회장이 바뀌어도 그대로 인계할 수 있습니다. 운영진 개인 계정은 멤버로만 추가합니다.

### 1. Supabase

1. 공식 계정의 organization "AIKU"에 프로젝트를 **서울(ap-northeast-2)** 리전으로 만듭니다.
2. 로컬에서 스키마를 올립니다.

   ```bash
   pnpm exec supabase login
   pnpm exec supabase link --project-ref <프로젝트 ref>
   pnpm exec supabase db push        # supabase/migrations 적용 (표, 함수, RLS, ops)
   ```

3. Project Settings → API Keys에서 Project URL, publishable key, secret key를 확인합니다. **secret key는 절대 코드나 브라우저에 넣지 않습니다.**

**회원 로그인:** 처음 로그인할 때 이름·가입 기수·학번으로 본인을 확인하면 명단의 회원과 연결되고, 프로필 수정의 "로그인 방법"에서 다른 방법을 더 연결할 수 있습니다.

- **AIKU 아이디:** Supabase의 Email provider와 `MEMBER_VERIFICATION_SECRET`만 있으면 됩니다.
- **Google:** Google Cloud Console → APIs & Services → Credentials에서 OAuth 클라이언트 ID(웹 애플리케이션)를 만들고, 승인된 리디렉션 URI에 `https://<프로젝트 ref>.supabase.co/auth/v1/callback`을 넣습니다.
- **GitHub:** AIKU-Official org의 Settings → Developer settings → OAuth Apps에서 앱을 만들고 같은 주소를 넣습니다.
- **Supabase:** Authentication → Providers에서 Google과 GitHub를 켜고 Client ID와 Secret을 넣습니다. Authentication → URL Configuration의 Site URL은 `https://aiku.kr`, Redirect URLs에는 `https://aiku.kr/login/callback`을 둡니다.

로컬에서 시험하려면 `supabase/config.toml`의 `[auth.external.google]`, `[auth.external.github]`을 `enabled = true`로 바꾸고 `SUPABASE_AUTH_EXTERNAL_*` 환경변수 네 개를 설정한 뒤 `pnpm db:stop && pnpm db:start`를 실행합니다. 이때 리디렉션 URI는 `http://127.0.0.1:54321/auth/v1/callback`입니다.

### 2. Cloudflare R2

1. 공식 계정의 Cloudflare에 버킷 `aiku-uploads`를 만들고, 커스텀 도메인 `files.aiku.kr`을 연결합니다.
2. 그 버킷만 읽고 쓸 수 있는 R2 API 토큰을 만들어 `STORAGE_S3_*`에 넣고, `NEXT_PUBLIC_STORAGE_URL`은 `https://files.aiku.kr`로 둡니다.

### 3. Vercel

1. 공식 계정의 Vercel(Hobby)에서 GitHub `AIKU-Official/aiku-page` 레포를 Import 합니다.
   - Hobby 플랜은 **public** org 레포만 배포할 수 있으니 레포를 public으로 유지합니다.
   - 빌드에 `tools/aiku-cli` submodule이 필요합니다(사이트가 `@aiku/core`를 가져다 씁니다).
2. Settings → Environment Variables에 `.env.example`의 변수를 모두 넣습니다.
   - `AIKU_AGENT_DB_URL`은 `aiku_agent` 역할로 Supabase pooler(transaction mode, 6543)에 붙는 주소입니다.
   - `NEXT_PUBLIC_*` 값을 바꾼 뒤에는 재배포해야 반영됩니다.
3. Settings → Domains에 `aiku.kr`을 연결합니다. 예전 주소 `aiku-page.vercel.app`도 그대로 열리지만(인쇄된 QR 코드용), 검색엔진에는 늘 `aiku.kr`을 알려 줍니다(`src/lib/site.ts`의 `siteOrigin`, `sitemap.xml`, `robots.txt`).
4. `vercel.json` 설정에 따라 함수는 서울(`icn1`) 리전에서 실행되고, `/api/cron/keepalive`가 매일 03:00 UTC에 실행됩니다.

MCP 서버(`tools/aiku-mcp`)는 별도의 Vercel 프로젝트로, 도메인 `mcp.aiku.kr`에 배포합니다.

## 운영과 인계 체크리스트

- **넘겨줄 것:**
  - GitHub org owner 권한
  - Vercel, Supabase, Cloudflare 공식 계정 로그인 정보와 2단계 인증 복구 코드
  - 도메인 `aiku.kr` 계정 (2027년 12월 20일 만료, 갱신 필요)
  - 이 정보들은 운영진 공유 드라이브에 보관하고, 레포에는 절대 넣지 않습니다.
- **관리자 인계:** 새 기수의 회장·부회장을 관리자 페이지에서 직책으로 등록하면 그들이 관리자가 됩니다. 모든 관리자 세션을 끊으려면 Vercel에서 `SESSION_SECRET`을 새 값으로 바꾸고 재배포합니다.
- **Supabase 무료 플랜:** 약 7일간 DB 활동이 없으면 일시정지됩니다. keepalive cron이 이를 막으니 `CRON_SECRET`이 설정돼 있는지 확인합니다.
- **백업과 파일 정리:** GitHub Actions가 매주 운영 DB를 비공개 R2 버킷 `aiku-backups`에 백업하고(`backup.yml`), 매일 밤 쓰이지 않는 파일을 지웁니다(`storage-gc.yml`). 실패 알림이 오면 Actions 탭에서 로그를 봅니다.
- **스키마 변경:**
  1. `pnpm exec supabase migration new <이름>`으로 마이그레이션을 만들고, 맨 위에 표가 어디에 붙는지와 누가 읽고 쓰는지를 적습니다.
  2. 로컬에 적용하고 `pnpm db:test`로 확인합니다.
  3. `pnpm db:types`(ops 함수를 바꿨으면 `pnpm db:types:ops`도)로 타입을 다시 생성합니다.
  4. **코드를 올리기 전에** `pnpm exec supabase db push`로 운영 DB에 적용합니다. 순서가 바뀌면 사이트가 깨집니다.

## 보안 메모

- **권한 검사:** 관리자 권한은 모든 Server Action과 관리자 페이지에서 직접 확인합니다(`src/lib/actions/admin-action.ts`). `proxy.ts`는 편의상 리다이렉트만 합니다.
- **DB 접근:** 방문자는 publishable key로 공개 콘텐츠를 **읽기만** 할 수 있습니다(RLS). 사이트의 쓰기는 서버에서만 합니다. `aiku` 명령과 AI 에이전트는 표에 직접 닿지 못하고, `aiku_agent` 역할로 `ops` 함수만 부릅니다.
- **로그인 토큰:** `aiku` 명령과 MCP의 토큰은 aiku.kr이 발급하고, DB에는 SHA-256 해시로만 저장합니다. 명단의 회원만 연결을 승인할 수 있습니다.
- **개인정보:** 학번은 키를 건 해시로만 저장합니다. `data/`와 `.env*.local`은 git에 올리지 않습니다.
