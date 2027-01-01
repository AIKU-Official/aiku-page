<div align="center">

<img src="public/assets/aiku-logo-green.png" alt="AIKU" width="180" />

# AIKU 공식 홈페이지

고려대학교 딥러닝 학회 **AIKU**의 공식 홈페이지입니다.<br />
공개 웹사이트, 학회원용 Dashboard, 운영진용 관리 도구로 구성됩니다.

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

## 주요 기능

| | |
| --- | --- |
| **공개 사이트** | 소개, 활동, 커리큘럼, 역대 AIKUTHON, Members, 모집 안내(Contact). 모집 기간에는 홈과 Contact에 모집 공고를 표시합니다. |
| **프로젝트 아카이브** | 2023년 이후의 프로젝트를 시즌별로, 일반 권한 이상의 학회원에게만 제공합니다. 시즌, 수상(1·2·3등), 태그 필터와 본문 보기, 발표자료(PDF) 다운로드를 지원합니다. |
| **AIKUTHON** | 역대 대회의 과제, 평가 방식, 주최·주관·후원, 운영진, 수상 팀을 제공합니다. 공동 수상은 `\|`로 구분하여 표시합니다. |
| **Members** | 0기부터 현재까지의 회원 명단입니다. 이름·학과·직책 검색(초성 검색 포함)과 등급(주니어·시니어·OB)·기수 필터를 지원합니다. |
| **News** | 학회원의 수상 실적과 학회 소식을 연도별로 제공합니다. 홈에는 논문을 포함한 소식을 종류 구분 없이 최신순으로 3건씩 표시하고, 화살표로 이전 소식을 볼 수 있습니다. |
| **Publications** | 학회원이 발표한 논문을 연도별로, 한 번에 20편씩 제공합니다. 학회별로 필터링할 수 있고, 연도별 논문 수를 곡선 그래프로 표시합니다. 논문마다 arXiv, Hugging Face, GitHub, 프로젝트 페이지 중 등록된 링크를 아이콘으로 제공합니다. 학회원이 아닌 공동 저자는 "외 N인"으로 표시합니다. |
| **Dashboard** | 일반 권한 이상의 학회원 전용 페이지(`/dashboard`)입니다. 시즌 일정, DeepIntoDeep·Seminar·Momentum(주니어·시니어) 세션, 발표자료 업로드, 본인의 출석과 활동 점수 조회를 제공합니다. |
| **회원 로그인과 프로필** | AIKU 아이디, Google, GitHub로 로그인하며, 최초 로그인 시 이름·기수·학번으로 본인을 확인합니다. 하나의 회원에 여러 로그인 방법을 연결할 수 있습니다. 프로필의 내용과 공개 여부는 본인이 설정하고, 참여한 AIKUTHON, 발표한 논문과 수상 실적은 자동으로 표시됩니다. 참여한 프로젝트는 일반 권한 이상의 학회원에게만 표시됩니다. |
| **운영자 페이지** | 회장단이 출석부, 활동 점수, 조직도, 회원(가입 요청), 권한, 기수 전환, 시즌을 관리하고, 기수별 출석률과 활동 점수·무단결석·발표 분포를 그래프로 확인합니다(`/manage`). 모든 변경은 행 단위로 기록되며 배치 단위로 롤백할 수 있습니다. |
| **리크루팅** | 기술학술부장 이상의 회원이 리크루팅 일정을 관리합니다(`/recruiting`). |
| **관리자 페이지** | 루트가 전체 테이블을 단일 화면에서 직접 관리하고, 변경 기록을 조회하거나 되돌립니다(`/admin`). |
| **CLI와 MCP** | 터미널의 `aiku` 명령 또는 Claude 등 AI 에이전트에서 운영 연산을 실행합니다. 복수의 회원과 회차를 일괄 처리하며, 저장 전에 변경 내용을 검증(dry run)합니다. |

## 화면

| Members | 커리큘럼 |
| --- | --- |
| <img src="docs/screenshots/members.png" alt="등급과 기수로 걸러 보는 회원 명단" /> | <img src="docs/screenshots/curriculum.png" alt="2-Track 커리큘럼" /> |

<img src="docs/screenshots/aikuthon.png" alt="HAIKUTHON의 주최·주관·후원과 수상 팀" width="100%" />

## 기술 구성

| 영역 | 사용 기술 |
| --- | --- |
| 웹 | Next.js 16 (App Router, TypeScript), React 19, Tailwind CSS v4 |
| 데이터 | Supabase (Postgres, Auth). 공개 페이지는 1시간 주기로, 콘텐츠 저장 시에는 즉시 재생성합니다(ISR). |
| 파일 | 비공개 Cloudflare R2 버킷. 이미지와 발표자료는 R2에, 파일 키는 DB에 저장하고, 사이트(`/files`, `/download`)가 열람 권한을 확인한 뒤 전달합니다. |
| 운영 도구 | `tools/aiku-cli` (`@aiku/core` 연산 카탈로그, Rust로 만든 `aiku` 명령), `tools/aiku-mcp` (MCP 서버, `mcp.aiku.kr`) |
| 배포 | Vercel (`main`에 푸시하면 자동 배포), GitHub Actions (CI, 매일 밤 파일 정리, 매주 백업) |
| 테스트 | Vitest (단위), pgTAP (DB 함수), Playwright (E2E) |

## 로컬 개발 환경

요구 사항: Node.js 24, pnpm, Docker Desktop(로컬 Supabase). 클라우드 계정 없이 전체 기능을 로컬에서 실행할 수 있습니다.

```bash
git submodule update --init   # tools/aiku-cli, tools/aiku-mcp
pnpm install
pnpm db:start                 # 로컬 Supabase 실행 (최초 실행 시 이미지 다운로드)
cp .env.example .env.local    # 환경 변수 설정
pnpm db:reset                 # 마이그레이션과 예시 데이터(supabase/seed.sql) 적용 (DB 초기화)
pnpm dev                      # http://localhost:3000
```

`.env.local`의 주요 환경 변수는 다음과 같습니다. 전체 설명은 `.env.example`에 있습니다.

- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`: `pnpm exec supabase status`에 나오는 `API_URL`, `PUBLISHABLE_KEY`, `SECRET_KEY`
- `STORAGE_S3_ACCESS_KEY_ID`, `STORAGE_S3_SECRET_ACCESS_KEY`: 같은 출력의 S3 Access Key, S3 Secret Key (로컬 환경에서는 Supabase 스택이 R2를 대체합니다)
- `SESSION_SECRET`, `MEMBER_VERIFICATION_SECRET`: `openssl rand -base64 48`로 만든 값
- `CRON_SECRET`: `openssl rand -hex 24`로 만든 값
- `AIKU_AGENT_DB_URL`: `aiku` 명령과 MCP가 쓰는 게이트웨이(`/api/ops`)를 로컬에서 테스트할 때 필요합니다. `pnpm db:agent:local`로 생성합니다.

### 주요 명령어

| 명령어 | 설명 |
| --- | --- |
| `pnpm dev` | 개발 서버 |
| `pnpm build` / `pnpm start` | 프로덕션 빌드 / 실행 |
| `pnpm lint` / `pnpm typecheck` / `pnpm test` | 린트 / 타입 검사 / 단위 테스트 |
| `pnpm db:test` | DB 함수 테스트 (pgTAP, `supabase/tests`) |
| `pnpm test:e2e` | Playwright 스모크 테스트 (`pnpm build` 후, 로컬 DB와 데이터가 있어야 함) |
| `pnpm db:start` / `pnpm db:stop` | 로컬 Supabase 시작 / 종료 (Studio: http://127.0.0.1:54323) |
| `pnpm db:reset` | 로컬 DB를 마이그레이션 기준으로 초기화하고 예시 데이터(`supabase/seed.sql`, 로컬 전용) 적용 |
| `pnpm db:types` / `pnpm db:types:ops` | DB 스키마에서 사이트의 타입 / `@aiku/core`의 `ops` 함수 타입 재생성 |
| `pnpm db:agent:local` | 로컬 `aiku_agent` 역할의 비밀번호를 생성하여 `.env.agent.local`에 저장 |
| `pnpm storage:gc [--apply]` | 참조되지 않는 업로드 파일 조회 / 삭제 (운영 환경에서는 매일 자동 실행) |

## 폴더 구조

```text
src/
  app/(public)/        공개 페이지 (about, activities, projects, aikuthon, members, news, publications, contact, privacy)
                       와 로그인한 회원의 페이지 (dashboard, profile)
  app/(admin)/         로그인, 운영자 페이지(/manage), 리크루팅(/recruiting), 관리자 페이지(/admin), aiku 명령 연결(/cli), MCP 로그인 동의(/oauth)
  app/api/             ops 게이트웨이, OAuth 토큰, 페이지 재생성, keepalive cron
  actions/             Server Actions (콘텐츠 저장, 회원 확인과 계정 연결, 프로필, 발표, 업로드)
  components/          화면 컴포넌트 (layout, home, projects, aikuthon, members, studio, profile, admin, ui …)
  lib/                 데이터 조회, 인증과 권한, OAuth, 시즌 규칙, 마크다운, 파일 버킷, 페이지 재생성 목록
  proxy.ts             관리자 세션이 없는 /admin, /manage 요청을 /login으로 리다이렉트
supabase/migrations/   DB 스키마, 권한(RLS), ops 함수
supabase/tests/        DB 함수 테스트 (pgTAP)
tools/aiku-cli/        submodule: @aiku/core (연산 카탈로그), aiku 명령 (Rust)
tools/aiku-mcp/        submodule: MCP 서버
scripts/               Notion·캘린더 가져오기, 파일 정리, 공용 Python 도구(aiku_db.py)
.github/workflows/     CI, 파일 정리(매일), 백업(매주)
tests/e2e/             Playwright 스모크 테스트
public/assets/         로고, 파비콘, 배경 이미지
docs/screenshots/      이 문서의 화면 캡처
```

## 데이터 구조

모든 콘텐츠는 Supabase(Postgres) 테이블에 저장하며 소스 코드에 포함하지 않습니다(소개·활동·커리큘럼의 설명 문구는 예외). 데이터는 **시즌** 단위로 구성됩니다: 겨울(1–2월), 1(3–6월), 여름(7–8월), 2(9–12월). 이름은 `26-1`, `26-여름`, `26-2`, `26-겨울` 형식을 사용하며, 명령에는 `26-1`, `26-summer`, `26-2`, `26-winter`로 입력합니다.

```text
seasons ──< projects ──< project_members >── members >── generations
        ├─< aikuthons ──< aikuthon_partners (주최·주관·후원), aikuthon_awards ──< aikuthon_award_members
        │              └─< aikuthon_organizers (운영진)
        └─< activity_sessions (학회 일정 전부) ──< attendance >── members
                 ├── session_kinds >── activity_programs (프로그램 > 종류: Networking Day > OT, MT, HYSKAI …)
                 └─< session_talks ──< session_talk_speakers, session_talk_files (PDF)

members ├── member_profiles      본인이 쓰는 프로필 (공개 여부 선택)
        ├── member_student_ids   본인 확인용 학번 해시 (원문은 저장하지 않음)
        ├── member_accounts      한 회원에 로그인 방법 여러 개
        └── member_positions     기수별 직책 (회장, 부회장, 부서장 5명, 부서별 부원)

recruitments                     리크루팅 회차 → transitions(기수 전환 계획) → transition_members, transition_sessions
official_days                    공식 일정의 이름과 규칙 (예: handover_day = recruiting_final_day + 1)
news ──< news_members >── members   논문, 수상, 소식과 해당 학회원 (/news, /publications, 홈의 최근 소식)
admin_change_batches ──< admin_change_log   관리자 페이지와 ops의 모든 저장 기록 (롤백용)
```

- **활동 점수·출석**은 본인과 관리자만 조회할 수 있으며, 다른 학회원과 공개 사이트에는 노출되지 않습니다.
- **프로그램 세션**(DeepIntoDeep, Seminar, Junior·Senior Momentum)은 회차 번호가 필수이며 `12회` 형식으로 표기합니다. OT, MT 등 회차가 없는 행사는 Networking Day 아래의 종류로 등록합니다.
- **가져오기 스크립트**(`scripts/`)는 키 기준으로 갱신하므로 재실행해도 중복이 발생하지 않습니다. 기본 동작은 dry run이며 `--apply`를 지정해야 반영합니다. 원본 데이터에는 개인정보가 포함되므로 `data/`에 보관하고 git에 커밋하지 않습니다.

```bash
python3 scripts/import-aikuthons.py .env.local            # dry run
python3 scripts/import-aikuthons.py .env.local --apply    # 실제 반영
```

## 권한

모든 접근과 수정은 직책이나 등급이 아니라 회원에게 배정된 권한으로 판정합니다. 권한은 다섯 가지이며, `public.member_access`에 저장하고 `public.member_levels`에서 판정합니다. 아래로 갈수록 앞 단계의 범위를 포함합니다.

| 권한 | 대상 | 범위 |
| --- | --- | --- |
| 외부 | 명예 OB, 외부인 | 공개 사이트와 본인 프로필. Dashboard, 프로젝트, 파일, CLI와 MCP는 이용할 수 없습니다. |
| 일반 | 활동 학회원 | Dashboard, 프로젝트, 발표자료, 본인 기록, CLI와 MCP |
| 기술학술부장 | 현재 기수의 기술학술부장 | 회원 개인 기록(활동 점수, 출석, 프로필, 계정)을 제외한 전체 권한. 명단은 조회만 가능합니다. |
| 회장단 | 현재 기수의 회장·부회장 | 관리자 페이지(`/admin`), 변경 기록 전체 삭제, 루트 이전을 제외한 전체 권한 |
| 루트 | `access.roots`에 등록된 회원 1명 | 전체 권한. 본인이 다른 회원에게 이전할 때까지 유지됩니다. |

- **배정:** 운영자 페이지의 권한 탭(`/manage/access`) 또는 `aiku access set`으로 변경합니다.
- **외부와 일반:** 모든 회원에게 기본으로 배정되며, 등급이 명예 OB로 변경되면 외부로, 명예 OB에서 해제되면 일반으로 전환됩니다.
- **기술학술부장, 회장단:** 기수의 임기에 속합니다. 리크루팅 시작일(`recruiting_start_day`)부터 최종합격자 발표일(`recruiting_final_day`)까지는 현재 기수와 차기 기수의 담당자가 권한을 공동으로 보유하고, 발표일 다음 날인 권한 전환일(`handover_day`)부터는 차기 기수의 담당자만 보유합니다. 권한 전환일은 직접 입력하지 않으며, 공식 일정의 규칙(`official_days`)에 따라 계산됩니다. `aiku days list`로 조회합니다.
- **직책과의 관계:** 회장, 부회장, 기술학술부장으로 지정하면 해당 임기의 권한이 함께 배정되고, 해제하면 회수됩니다. 직책 자체에는 권한이 없으므로 이후 권한만 별도로 변경할 수 있습니다. 나머지 네 부장에게는 권한이 배정되지 않습니다. 모든 직책은 기수와 함께 `president:9`(9기 회장)처럼 표기하며, 기수를 생략하면 현재 기수의 직책을 가리킵니다. 차기 기수의 담당자는 운영자 페이지의 기수 전환 탭(`/manage/transition`) 또는 `aiku positions set --title president:9`로 미리 지정하며, 권한 전환일 전까지 공개 페이지에는 표시되지 않습니다.

별도의 관리자 계정은 없으며, 회장단은 회원 계정으로 로그인하여 운영자 페이지를 이용합니다.

## 콘텐츠 관리

**관리자 페이지(`/admin`):** 루트의 계정 메뉴에 표시되는 `관리자`에서 전체 테이블을 관리합니다.

- **변경 기록:** 각 저장은 하나의 배치로 기록되며, 관리자 페이지의 변경 기록에서 배치 단위로 롤백할 수 있습니다.
- **공개 페이지 반영:** 저장 시 변경된 테이블에 해당하는 페이지를 즉시 재생성합니다. Supabase 대시보드에서 직접 수정한 내용은 최대 1시간 후에 반영됩니다.
- **파일:**
  - 발표자료는 PDF, 이미지는 PNG, JPG, WebP, GIF를 지원합니다.
  - 파일은 브라우저에서 R2로 직접 업로드됩니다. 참조되지 않는 파일은 업로드 후 하루가 지나면 야간 작업에서 삭제되므로, 파일 키를 저장하는 열을 추가할 때는 `scripts/storage-gc.ts`의 `referencedPaths`에도 등록해야 합니다.
- **프로젝트 설명**은 마크다운으로 작성하고 저장합니다.

**코드에서 관리하는 문구:** 소개, 활동, 커리큘럼, Contact 페이지의 설명 문구는 `src/app/(public)/<페이지>/page.tsx`에서 관리합니다. 공식 채널 링크와 메뉴는 `src/lib/site.ts`에 있습니다.

## CLI와 MCP

학회 운영 업무(명단, 직책, 권한, 가입 요청, 일정, 출석, 활동 점수, 발표와 발표자료, 프로젝트와 그 파일, 태그, 논문, 소식, 리크루팅, 시즌, AIKUTHON, 변경 기록, 운영 현황, 본인의 TODO와 캘린더 구독)는 80개의 **연산**으로 정의되어 있습니다. 각 연산은 DB `ops` 스키마의 함수 하나에 대응하며, 해당 함수가 회원의 권한을 검증하고 변경을 기록합니다. `aiku` 명령과 MCP 도구는 aiku.kr의 게이트웨이(`/api/ops`)를 통해 이 함수를 호출합니다.

```sh
brew install aiku-official/aiku/aiku     # macOS, Linux (Windows는 aiku-cli의 Releases)
aiku login                               # aiku.kr 계정으로 인증
aiku points add --generation 7 --points -1 --title "세미나 무단 불참"
aiku attendance take --season 26-2 --kind seminar --number 3 --absent 홍길동,김철수
aiku attendance set --season 26-2 --kind seminar --numbers 3-4 --members 홍길동,김철수 --status excused_absent --reason 수업
aiku history undo --batch <id>           # 배치 롤백
```

- **집합 단위 연산:** 회원은 이름 목록(`--members`) 또는 `--generation`, `--grade`, `--all`로, 세션은 `--numbers 3-4` 형식으로 지정합니다. 동명이인은 `홍길동(7)` 형식으로 기수를 지정하고, 명단에 없는 참가자는 `--guests`로 지정합니다.
- **사전 검증(dry run):** 쓰기 연산은 변경 내용을 출력하고 확인 후에 저장합니다. 비대화형 환경에서는 `--yes`가 필요합니다.
- **AI 에이전트:** Claude 등 MCP 클라이언트에 `https://mcp.aiku.kr/mcp`를 커넥터로 추가하고 aiku.kr 계정으로 인증하면 동일한 연산을 동일한 권한으로 실행할 수 있습니다.
- 자세한 사용법은 [aiku-cli](https://github.com/AIKU-Official/aiku-cli)와 [aiku-mcp](https://github.com/AIKU-Official/aiku-mcp) README에 있습니다.

연산을 추가할 때는 이 저장소에 `ops` 함수(마이그레이션, pgTAP 테스트, `ops_permissions` 테스트 갱신)를, aiku-cli의 `@aiku/core`에 카탈로그 항목을 함께 추가합니다. 도구 저장소의 변경은 해당 저장소의 `main`에 먼저 푸시한 후 이 저장소의 submodule 포인터를 갱신합니다.

## 배포

> 계정은 개인 계정이 아니라 **AIKU 공식 계정**(GitHub org 등록 메일 `ku.deepintodeep@gmail.com`)으로 생성해야 회장 교체 시 인계할 수 있습니다. 운영진의 개인 계정은 멤버로만 추가합니다.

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

1. 공식 계정의 Cloudflare에 버킷 `aiku-uploads`를 만듭니다. 공개 주소(r2.dev, 커스텀 도메인)는 연결하지 않습니다.
2. 그 버킷만 읽고 쓸 수 있는 R2 API 토큰을 만들어 `STORAGE_S3_*`에 넣습니다.

### 3. Vercel

1. 공식 계정의 Vercel(Hobby)에서 GitHub `AIKU-Official/aiku-page` 레포를 Import 합니다.
   - Hobby 플랜은 **public** org 레포만 배포할 수 있으니 레포를 public으로 유지합니다.
   - 빌드에 `tools/aiku-cli` submodule이 필요합니다(사이트가 `@aiku/core`를 가져다 씁니다).
2. Settings → Environment Variables에 `.env.example`의 변수를 모두 넣습니다.
   - `AIKU_AGENT_DB_URL`은 `aiku_agent` 역할로 Supabase pooler(transaction mode, 6543)에 붙는 주소입니다.
   - `NEXT_PUBLIC_*` 값을 바꾼 뒤에는 재배포해야 반영됩니다.
3. Settings → Domains에 `aiku.kr`을 연결합니다. 이전 주소 `aiku-page.vercel.app`은 인쇄된 QR 코드를 위해 유지하며, 검색엔진에는 `aiku.kr`을 표준 주소로 제공합니다(`src/lib/site.ts`의 `siteOrigin`, `sitemap.xml`, `robots.txt`).
4. `vercel.json` 설정에 따라 함수는 서울(`icn1`) 리전에서 실행되고, `/api/cron/keepalive`가 매일 03:00 UTC에 실행됩니다.

MCP 서버(`tools/aiku-mcp`)는 별도의 Vercel 프로젝트로, 도메인 `mcp.aiku.kr`에 배포합니다.

## 운영과 인계 체크리스트

- **인계 항목:**
  - GitHub org owner 권한
  - Vercel, Supabase, Cloudflare 공식 계정 로그인 정보와 2단계 인증 복구 코드
  - 도메인 `aiku.kr` 계정 (2027년 12월 20일 만료, 갱신 필요)
  - 이 정보들은 운영진 공유 드라이브에 보관하고, 레포에는 절대 넣지 않습니다.
- **관리자 인계:** 운영자 페이지의 기수 전환 탭에서 임원, 활동 OB, 신입 회원 명단, 정기 활동 일정을 순서대로 준비하고, 최종합격자 발표일부터 전환을 실행합니다(`aiku transition run`). 권한은 리크루팅 시작일부터 공동으로 적용되고, 최종합격자 발표일 다음 날에 차기 기수로 전환됩니다. 지정하지 않은 경우 새 기수의 회장·부회장을 운영자 페이지의 조직도에서 등록하면 회장단 권한이 함께 배정됩니다. 루트 권한은 자동으로 이전되지 않으므로, 루트가 운영자 페이지의 권한 탭에서 직접 이전합니다. 모든 관리자 세션을 종료하려면 Vercel에서 `SESSION_SECRET`을 새 값으로 바꾸고 재배포합니다.
- **Supabase 무료 플랜:** 약 7일간 DB 활동이 없으면 일시정지됩니다. keepalive cron이 이를 방지하므로 `CRON_SECRET` 설정을 확인합니다.
- **백업과 파일 정리:** GitHub Actions가 매주 운영 DB를 비공개 R2 버킷 `aiku-backups`에 백업하고(`backup.yml`), 매일 참조되지 않는 파일을 삭제합니다(`storage-gc.yml`). 실패 알림을 받으면 Actions 탭에서 로그를 확인합니다.
- **스키마 변경:**
  1. `pnpm exec supabase migration new <이름>`으로 마이그레이션을 만들고, 상단 주석에 테이블의 관계와 읽기·쓰기 권한을 기술합니다.
  2. 로컬에 적용하고 `pnpm db:test`로 확인합니다.
  3. `pnpm db:types`(ops 함수를 바꿨으면 `pnpm db:types:ops`도)로 타입을 다시 생성합니다.
  4. **코드를 올리기 전에** `pnpm exec supabase db push`로 운영 DB에 적용합니다. 순서를 지키지 않으면 운영 사이트에 장애가 발생합니다.

## 보안

- **권한 검사:** 관리자 권한은 모든 Server Action과 운영자·관리자 페이지에서 직접 확인합니다(`src/lib/actions/admin-action.ts`). `proxy.ts`는 편의상 리다이렉트만 합니다.
- **DB 접근:** 방문자는 publishable key로 공개 콘텐츠를 **읽기만** 할 수 있습니다(RLS). 사이트의 쓰기는 서버에서만 합니다. `aiku` 명령과 AI 에이전트는 테이블에 직접 접근할 수 없으며, `aiku_agent` 역할로 `ops` 함수만 호출합니다.
- **로그인 토큰:** `aiku` 명령과 MCP의 토큰은 aiku.kr이 발급하고, DB에는 SHA-256 해시로만 저장합니다. 명단의 회원만 연결을 승인할 수 있습니다.
- **개인정보:** 학번은 키를 건 해시로만 저장합니다. `data/`와 `.env*.local`은 git에 커밋하지 않습니다.
