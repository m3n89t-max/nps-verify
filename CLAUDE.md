# CLAUDE.md

## 프로젝트 개요
폐가전 회수여부 검증 시스템 (NPS × SAP 교차 검증).
고객만족도(NPS) 설문에서 "폐가전을 수거했다"고 응답한 고객이
SAP 상 실제 입고 처리되었는지 3종 데이터를 교차 분석한다.
미입고 시 **정도물류 위배 의심** 건으로 분류하여 확인 리스트를 출력한다.

---

## 데이터 소스 (3종)

### 1. NPS 설문 엑셀
- 출처: `capi.kmaresearch.co.kr/survey/20230215/page/login.asp`
- **자동 다운로드**: 웹 UI에 ID/PW 입력창 제공 → 입력 시 서버가 사이트 로그인 후 날짜별 엑셀 전부 자동 다운로드
- **E열** = `센터` — 전국 데이터이므로 **`제주`만 추출** (필수 필터)
- **N열** = `배달번호` (매칭 키, `734…` 번호대)
- **AX열** = `폐가전 수거여부` / **AY열** = `폐가전 수거제품_1`
- 추출 조건: 센터 = **"제주"** AND 수거여부 = **"예"** AND 수거제품 값 존재

### 2. SAP ZLEK50060 (폐가전 입고 리스트)
- 플랜트 **L106**, 기간 = 당월 1일 ~ 현재, **Overall** 선택 후 F8 → 다운로드
- **J열** = `Reference Number` (**매칭 키**, `734…` 번호대 = NPS 배달번호와 동일)
- **I열** = `Delivery` (입고문서 자체번호 `608…` — 매칭 키 아님)
- **N열** = `G/R Status` — **"Y"인 행만 실제 입고 완료**로 인정 (공백/GRNN·수량0 = 미입고 → 제외)
- 다운로드는 사용자 제공 VBS 또는 수동 → 엑셀 업로드

### 3. SAP ZRLEK51270 (배차정보)
- 고객별 배달 제품 목록 (1고객 다수 제품 가능)
- **P열** = `delivery` (매칭 키, `734…` 번호대)
- **V열** = `Customer` (2차 동일 고객 묶음 키)
- **L열** = `G/I date` (2차 "같은 날" 판정 키)
- 기사가 폐가전 수거를 **같은 날 같은 고객의 다른 배달 제품에 등록**했을 수 있음 → 2차 검증용

> 3개 파일을 한 화면에서 동시 업로드하여 분석 시작한다.

---

## 검증 로직 (핵심 도메인 규칙)

### 매칭 키 (배달번호 = `734…` 번호대)
| 파일 | 열 | 컬럼명 | 비고 |
|------|----|--------|------|
| NPS | N | 배달번호 | `734…` |
| ZLEK50060 | **J** | Reference Number | `734…` ✅ 매칭 키 (I열 Delivery `608…`은 아님) |
| ZRLEK51270 | P | delivery | `734…` |
| ZRLEK51270 | V | Customer | 2차 동일 고객 그룹 키 |

> ⚠️ ZLEK50060의 I열(Delivery)은 입고문서 자체번호(`608…`)라 NPS와 번호대가 다름.
> NPS 배달번호와 같은 `734…` 값은 **J열(Reference Number)**에 있으므로 J열이 매칭 키.
> 입고 인정은 **N열 G/R Status = "Y"** 행만.

### 단계
1. **1차 매칭**: NPS(센터=제주, 수거"예") 배달번호(N) ↔ ZLEK50060 **Reference(J)** (G/R Status=Y 행만) → **미입고 후보 도출**
2. **2차 매칭**: 미입고 후보 → ZRLEK51270(P)에서 배달번호 찾아 **고객(V) 식별** + **같은 고객·같은 날(G/I date L)**의 다른 배송이 ZLEK50060(J, G/R=Y)에 입고됐는지 재조회
3. **최종 판정**: 2차에도 미매칭 → 정도물류 위배 의심 (**고객명과 함께 리스트 출력**)

### 판정 상태
| 상태 | 의미 |
|------|------|
| `MATCHED` | 정상 입고 확인 |
| `MATCHED_OTHER` | 동일 고객 타제품에 수거 등록됨 (정상) |
| `NOT_RECEIVED` | NPS 수거"예"인데 SAP 미입고 → **위배 의심, 확인 필요** |
| `UNKNOWN` | 매칭 불가 (주문번호 누락 등) → 수동 보정 |

---

## 구현 규칙
- 분석/판정 로직은 **서버에서만** 수행
- 업로드 원본 파일 반드시 저장 (재현 가능해야 함)
- 매칭 실패는 `UNKNOWN` 처리 후 수동 보정 UI 제공
- 결과는 엑셀로 내보내기 가능해야 함 (확인 필요 리스트)
- SAP 자동화(VBS)는 사용자가 제작·제공 → 시스템은 결과 엑셀 처리만 담당

---

## 기술 스택 (dispatch와 동일)
- Next.js 16 + TypeScript + Tailwind CSS 4
- Prisma + **SQLite** (파일 DB — USB 이동 가능)
- exceljs (엑셀 파싱/생성), iconv-lite

---

## 운영 환경 — USB / 보안PC
- **상대경로만 사용**, 절대경로 금지
- **외부 CDN 금지** — 모든 자산 로컬 번들 (보안PC 오프라인 가능성)
- DB는 `prisma/*.db` 단일 파일 — USB 백업 bat 제공 (`DB백업_USB.bat` 방식)
- NPS ID/PW는 `.env` 저장이 아닌 **웹 UI 입력창**으로 받아 세션 중에만 사용 (보안PC 고려)
- NPS 자동 다운로드는 미사용 권장 → **3종 엑셀 수동 다운로드 후 업로드** (보안PC 오프라인)

### 배포 방식 — 슬림 standalone (권장)
- 전체 `node_modules`(~800MB) 대신 **프로덕션 빌드 standalone 번들(~120-200MB)**만 보안PC로 이동
- `next.config.ts`: `output:'standalone'` + `outputFileTracingRoot`(상위 stray lockfile 회피) +
  Prisma 런타임 패키지만 명시 포함(studio-core·engines·dev 제외)
- **`배포패키지_생성.bat`** 실행 → 빌드 + 슬림 패키지(`.\배포` 또는 인자로 `D:\폐가전검증_실행`) 생성
- 보안PC: 배포 폴더 복사 후 **`실행.bat`**(`node server.js`, 포트 3000) 더블클릭 (Node.js LTS 필요)
- 검증됨: 슬림 번들에서 홈·`/api/results`(Prisma DB 쿼리) 정상 동작
- 개발/재빌드는 인터넷 PC에서 (full `node_modules` 필요). 소스는 git 보관.

### 실행 스크립트
| 스크립트 | 용도 |
|----------|------|
| `배포패키지_생성.bat` | 슬림 standalone 배포 패키지 생성 (빌드 포함) |
| `배포_실행.bat`(→배포폴더 `실행.bat`) | 보안PC 슬림 실행 (`node server.js`) |
| `보안PC_실행.bat` | (대안) full 프로젝트 dev 모드 실행 |
| `USB_전체백업.bat` / `DB백업_USB.bat` | full 프로젝트·DB USB 백업 |

---

## 코딩 후 검증 프로세스

### 1단계 — 타입 체크
```bash
node node_modules/typescript/bin/tsc --noEmit
```

### 2단계 — 도메인 로직 검증 (매칭 판정 테스트 케이스)
```
# NPS"예" + ZLEK50060 입고      → MATCHED
# NPS"예" + 타제품으로 입고      → MATCHED_OTHER
# NPS"예" + 입고 없음            → NOT_RECEIVED
# 주문번호 없음                  → UNKNOWN
# NPS"아니오"                    → 분석 제외
```

### 3단계 — 빌드 확인
```bash
node node_modules/next/dist/bin/next build
```

---

## .gitignore 필수 항목
```
node_modules/
.next/
.env
*.db
*.log
uploads/
```

---

## GitHub 저장소
- Remote: `https://github.com/m3n89t-max/nps-verify.git`
- Branch: main
- `.env`, `*.db`, `uploads/` 절대 커밋 금지

```bash
git init
git remote add origin https://github.com/m3n89t-max/nps-verify.git
git branch -M main
git add -A
git commit -m "init: 폐가전 회수 검증 시스템 초기 구성"
git push -u origin main
```

---

## 미확정 사항 (개발 전 확인)
- [ ] NPS 사이트 다운로드 페이지 구조 확인 (로그인 폼 필드명, 엑셀 링크 형식) → 자동화 구현
- [x] 엑셀 샘플 3종 실측 검증 완료 (2026-06-12)
  - NPS: 센터=**E열**(제주만), 배달번호=**N열**(`734…`), 수거여부=AX, 수거제품=AY
  - ZLEK50060: 매칭 키=**J열 Reference**(`734…`), 입고 인정=**N열 G/R Status="Y"** (I열 Delivery는 `608…`로 매칭 키 아님)
  - ZRLEK51270: delivery=**P열**(`734…`), 2차 동일고객 그룹=**V열 Customer**
