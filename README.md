# 빚 탈출 수첩 — 대출 상환 전략 보조기 (`debt-payoff-strategy-calc`)

여러 대출(카드론·신용대출·할부)을 한곳에 적어 두면 **눈사태(고금리 우선) vs 눈덩이(작은 잔액 우선)** 상환 순서를 월별 복리로 비교하고, **중도상환수수료 손익분기**, **매달 추가 상환 효과**, **빚 탈출 게이지·마일스톤·오늘의 응원**까지 보여 주는 무료 웹툴입니다.

- 대상 배포 주소(예정): `https://koreansumilim.github.io/debt-payoff-strategy-calc/`
- 2026-12-26 로컬 제작·검증 완료 (원격 푸시·배포·루트 포털·GSC 등록·외부 계정은 **미실행** — 05:00 아침 브리핑 후 진행)
- 기존 `projects/loan-repayment-calc/`(이자줄임표)는 수정하지 않았고, 새 웹툴 안에서 상호 링크만 겁니다.

## 구성

| 파일 | 설명 |
| --- | --- |
| `index.html` | 크림 노트/보드형 2탭 UI(① 전략 계산 ② 빚 탈출·오늘의 응원) · 히어로 · 고지문 2곳 · JSON-LD(WebApplication + FAQPage 6문항) · OG/Twitter · canonical · manifest |
| `styles.css` | 따뜻한 크림·세이지 민트·버터 옐로우·살구 코랄·라일락 팔레트, 테이프·노트 카드 스타일, 헤드라인 세리프(Noto Serif CJK KR → AppleMyungjo → Georgia). 모바일 390/320px 대응. 외부 폰트/CDN 없음 |
| `app.js` | 계산 엔진(`window.DebtPayoff.engine`: `simulate`·`earlyRepayment`·`sortLoans`·`estimateRemainingMonths`·`validateLoans`·`amortizationPayment`) + 렌더·이벤트·localStorage·백업·요약 복사 |
| `config.js` | `window.DEBT_PAYOFF_CONFIG`. `analytics.goatcounter`·`paidGuide`·`coupangMidBanner`·`coupangBanner` 모두 **enabled:false · url:''** 슬롯만, `related.interestCutter` 상호 링크 |
| `a2hs.js` | `projects/shared/a2hs.js`와 바이트 동일(홈 화면에 추가 버튼) |
| `manifest.webmanifest` · `favicon.svg` · `icons/` | PWA 기본 파일 · 아이콘 192/512/apple-touch(180) |
| `sitemap.xml` · `robots.txt` · `.nojekyll` | 검색 크롤링 (lastmod 2026-12-26) |
| `previews/` | `og.png`(1200×630) + 데스크톱/모바일 스크린샷 |
| `tests/verify_app.py` | 로컬 전수 검증 156항목 → `tests/report.json` |
| `tests/make_assets.py` | 아이콘·OG 이미지 생성(PIL) |
| `tests/preview_tab1_desktop.png` · `preview_tab1_mobile.png` · `preview_tab2_mobile.png` | 검증 시 자동 저장되는 필수 스크린샷 |

## 계산 기준

- **월 이자** = 잔액 × (연이자율 ÷ 12 ÷ 100) — 매월 복리. 금액은 원 단위, 이자율·수수료율은 % 단위.
- **여러 대출 시뮬레이션** (`simulate(loans, strategy, extraMonthly, lumpSum)`)
  - 매달 모든 대출에 *월 최소 상환액*을 내고, 남는 금액(완납된 대출의 최소 상환액 + 매달 추가 상환액)을 전략 순서 1순위 대출 하나에 몰아 상환.
  - **눈사태(avalanche)**: 연이자율 높은 순 → 잔액 적은 순. **눈덩이(snowball)**: 잔액 적은 순 → 연이자율 높은 순.
  - 목돈(`lumpSum`)은 우선순위 순서대로 즉시 선납(탭 2 ‘오늘 아낀 돈 보태기’).
  - **무한루프 방지**: 한 달 뒤 총 잔액이 줄지 않으면 `feasible:false, reason:'stagnant'`, 600개월(50년) 도달 시 `reason:'max_months'`.
  - 출력: `months`, `totalInterest`, `totalPaid`, `order[]`(우선순위 + 대출별 `payoffMonth`), `perLoan[]`, `history[{month,balance}]`(차트용).
- **중도상환수수료 손익분기** (`earlyRepayment({amount, rate|annualRate, months|remainingMonths, feeRate, feeMonths})`)
  - 수수료 = 상환액 × 수수료율 ÷ 100 (단, `feeMonths(수수료 부과 남은 개월)=0`이면 면제 0원).
  - 절감 이자: **원리금균등** = `M×n − P` (`M = P·r ÷ (1−(1+r)^−n)`, `r=연이율/1200`), **단순** = `P·r·n`.
  - 손익분기 개월 = `ceil(수수료 ÷ 월 이자)` (월 이자 = `P·r`; 이자율 0%면 회수 불가 = Infinity).
  - 결론 배지 3종:
    - `good` — `지금 갚는 게 유리해요 (약 N원 이득)` ← `savedEqui − fee > 0` (면제 포함)
    - `wait` — `N개월 이상 보유 시 유리해요` ← 지금 갚으면 손해지만, 수수료 부과 기간이 `N`개월 남아 그 뒤 갚으면 수수료 0원으로 이득일 때 (`N = feeMonths`, `feeMonths < remainingMonths`)
    - `bad` — `수수료가 더 커요` ← 그 밖 (부과 기간이 남은 기간보다 길거나 같을 때)
  - `waitBetter`(대출을 불러올 때): 기다렸다 갚는 순이득이 지금 갚는 순이득보다 크면 `tip` 문구 표시.
- **대출 불러오기 남은 기간 추정** = `ceil(−ln(1 − P·r ÷ 월최소상환액) ÷ ln(1+r))` (최소 상환액 ≤ 월 이자면 600개월, 0%면 `ceil(P/월상환액)`).
- **탈출 게이지**: 시작 총 부채 = 직접 수정값(manual) 또는 자동(지금까지 본 최대 잔액 합). 남은 잔액 = `max(0, 대출 잔액 합 − 모은 돈 누적)`, 누적 상환액 = `시작 부채 − 남은 잔액`, 진행률 = 누적 상환액 ÷ 시작 부채.
- **마일스톤**: 첫걸음 1% · 10% 돌파 · 25% 돌파 · 절반 달성 50% · 75% 돌파 · 완납! 100%. 새로 넘으면 축하 토스트 + 배지 팝 애니메이션, `celebrated`에 저장. 진행률이 내려가면 다시 축하 가능하도록 초기화.
- **오늘의 응원 한 줄**: 30개 풀, 접속(새로고침)할 때마다 직전 문구를 피해 새로 선택, ‘다른 한 줄 보기’도 직전 문구를 피해 선택.
- **금융 참고용 고지문** (탭 1·2 + 요약 복사 + 동적 결과 하단):
  `본 계산 결과는 참고용 모의 계산이며 실제 금융기관의 상환 조건·우대금리·수수료 산정 방식과 다를 수 있습니다. 투자 또는 대출 자문이 아닙니다.`

## 샘플 대출 3건 (초기 화면)

| 대출 | 잔액 | 연이자율 | 월 최소 상환액 | 수수료율 / 부과 남은 개월 |
| --- | ---: | ---: | ---: | --- |
| 카드론 | 9,000,000원 | 15.9% | 250,000원 | 0.8% / 6개월 |
| 자동차 할부 | 8,500,000원 | 4.9% | 250,000원 | 0.5% / 3개월 |
| 신용대출 | 6,000,000원 | 6.5% | 400,000원 | 0.5% / 12개월 |

- 총 잔액 23,500,000원 · 월 최소 상환액 합계 900,000원 (첫 달 이자 186,458원)

### 핵심 계산 결과 예시 (2026-12-26 검증 기준)

| 항목 | 결과 |
| --- | --- |
| 🏔 눈사태(고금리 우선) | 총 이자 **3,126,097원** · **30개월** · 2029년 6월 완납 · 순서 카드론(27개월차) → 신용대출(16개월차) → 자동차 할부(30개월차) |
| ⛄ 눈덩이(저잔액 우선) | 총 이자 **3,373,904원** · **30개월** · 순서 신용대출(16개월차) → 자동차 할부(24개월차) → 카드론(30개월차) |
| 이자 절약액 | 눈사태가 **247,807원** 덜 냄 |
| 매달 +300,000원 추가 상환 | 30개월 → **22개월 (−8개월)** · 총 이자 3,126,097원 → **1,995,972원 (−1,130,124원)** |
| 중도상환(카드론 3,000,000원 · 15.9% · 남은 50개월 · 수수료 0.8% · 부과 6개월) | 수수료 24,000원 vs 절감 이자 원리금균등 1,121,808원(단순 1,987,500원) → **지금 갚는 게 유리해요 (약 1,097,808원 이득)** · 손익분기 1개월 |
| 중도상환 `wait` 예시 (1,000만원 · 4% · 12개월 · 수수료 3% · 부과 6개월) | 수수료 300,000원 > 절감 이자 약 208,400원 → **6개월 이상 보유 시 유리해요** |
| 중도상환 `bad` 예시 (위에서 부과 24개월) | **수수료가 더 커요** |

## 저장 · 백업 · 개인정보

- 모든 기록(대출 목록·추가 상환액·중도상환 입력·시작 부채·작은 성취 기록·달성 배지·탭)은 브라우저 `localStorage["debtPayoffStrategy.v1.state"]`에 자동 저장. 로그인·서버 전송 없음.
- **💾 백업 저장** → `빚탈출수첩-백업-YYYYMMDD.json` 다운로드. **📂 백업 불러오기** → 같은 형식만 받아 복원(깨진 JSON은 상태 유지 + 안내).
- **📋 요약 복사** → 카톡·메모장용 텍스트(전략·순서·추가 상환·중도상환·게이지·고지문). 클립보드가 막히면 직접 복사 패널 표시.
- **샘플로 초기화**(대출 섹션 — 샘플 대출 3건으로 되돌리고 기록·추가 상환·시작 부채 수정을 비움) · **🗑 전체 비우기**(확인 대화상자 후 대출·기록 초기화해 빈 수첩으로).

## config.js 슬롯 (기본 전부 꺼짐 · 외부 요청 0건)

| 슬롯 | 기본값 | 위치 / 비고 |
| --- | --- | --- |
| `analytics.goatcounter` | `enabled:false, siteCode:''` | `enabled:true && siteCode`일 때만 `gc.zgo.at/count.js` 주입. 2026-12-26 05:00 아침 브리핑에서 대표님 확인 전까지 켜지 않음 |
| `paidGuide` | `enabled:false, url:''` | `#paid-guide-slot` (STEP 4 아래). 미확정 유료 상품(크몽·리틀리)은 가격·링크 하드코딩 금지 — 슬롯만 |
| `coupangMidBanner` | `enabled:false, url:''` | `#coupang-mid-slot` (대출 목록 아래 · ‘에디터 추천 팁’ 카드 · 11px 회색 대가성 문구) |
| `coupangBanner` | `enabled:false, url:''` | `#coupang-banner-slot` (페이지 하단 배너) |
| `related.interestCutter` | `https://koreansumilim.github.io/loan-repayment-calc/` | ‘대출이 딱 하나라면?’ 카드의 상호 링크(외부 요청 아님) |

## 검증

```bash
python3 tests/verify_app.py     # 156 / 156
```

- 정적 30항목: 파일·고지문 2곳·canonical/OG/manifest·스크립트 로컬 3개·CDN 없음·`fetch/XHR` 없음·JSON-LD·아이콘/OG 크기·`a2hs.js` 동일·config 슬롯 꺼짐·팔레트/미디어쿼리
- 엔진 41항목: 단일 대출·눈사태/눈덩이(독립 파이썬 레퍼런스 대조)·순서/완납 시점·0% 대출·최소 상환액 < 월 이자(stagnant)·600개월 상한·동률 정렬·추가 상환·목돈 선납·경고·남은 개월 추정·중도상환 good/wait/bad/면제/무효/0%·tip
- 브라우저(Playwright) 85항목 (ui 72 · mobile 10 · small320 3): 초기 렌더·차트 SVG·타임라인·배지·탭 전환(클릭·키보드)·응원 문구·게이지·마일스톤 돌파/초기화·시작 부채 수정/자동·대출 편집/추가/삭제·추가 상환 슬라이더/칩·중도상환 불러오기/wait/bad/면제/good·새로고침 영속·JSON 내보내기/전체 비우기/불러오기·깨진 JSON·요약 복사·콘솔 오류 0·외부 요청 0·실패 요청 0·390px/320px 가로 넘침 없음
- 결과: `tests/report.json` (총 156 · 통과 156 · 실패 0)

### 스크린샷

- `tests/preview_tab1_desktop.png` — 1280px · 탭 1 전체
- `tests/preview_tab1_mobile.png` — 390px · 탭 1 전체
- `tests/preview_tab2_mobile.png` — 390px · 탭 2(작은 성취 기록 2건 포함) 전체
- `previews/og.png`(1200×630) · `previews/desktop_tab1_full.png` · `previews/desktop_tab2_full.png` · `previews/result_desktop.png` · `previews/mobile_tab1_full.png` · `previews/mobile_tab2_full.png` · `previews/mobile_320_tab2.png`

## 배포 후 할 일 (미실행 — 05:00 브리핑 후)

1. `koreansumilim/debt-payoff-strategy-calc` 저장소 생성·전체 푸시(또는 기존 배포 방식) → `https://koreansumilim.github.io/debt-payoff-strategy-calc/` 확인
2. 루트 포털 `projects/root-portal` 카드·`sitemap.xml` URL 추가 (기존 39종 → 40종)
3. GSC 속성·사이트맵·색인 요청, 네이버 수집 요청(대표님 `suml5094`)
4. GoatCounter 적용 여부(대표님 확인) → `config.js`의 `analytics.goatcounter` 반영
5. 쿠팡 파트너스 중간/하단 링크(1팀 발급) → `coupangMidBanner`·`coupangBanner` 반영
6. 유료 가이드 확정 시 `paidGuide` 반영
