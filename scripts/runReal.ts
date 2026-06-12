/**
 * 실데이터 검증 러너 (DB 저장 없이 파싱→검증만 수행, 결과 리포트 출력)
 *
 * 실행:
 *   node --experimental-strip-types scripts/runReal.ts <ZLEK50060.xlsx> <ZRLEK51270.xlsx> <NPS_1.xlsx> [NPS_2.xlsx ...]
 *
 * 옵션:
 *   --group=V   ZRLEK51270 동일고객 그룹 열 (기본 V=Customer)
 */
import { readFileSync } from 'fs'
import { parseNps, parseZlek50060, parseZrlek51270 } from '../src/lib/excelParser.ts'
import { verify } from '../src/lib/verifyEngine.ts'

const args = process.argv.slice(2)
const groupArg = args.find((a) => a.startsWith('--group='))
const groupCol = groupArg ? groupArg.split('=')[1] : 'V'
const files = args.filter((a) => !a.startsWith('--'))

if (files.length < 3) {
  console.error('사용법: runReal.ts <ZLEK50060> <ZRLEK51270> <NPS_1> [NPS_2 ...]')
  process.exit(1)
}

const [zlekPath, zrlekPath, ...npsPaths] = files
const buf = (p: string) => readFileSync(p)

console.log('── 입력 파일 ──')
console.log('ZLEK50060 :', zlekPath)
console.log('ZRLEK51270:', zrlekPath, `(group=${groupCol})`)
console.log('NPS       :', npsPaths.join(', '))
console.log()

const npsRows = npsPaths.flatMap((p) => parseNps(buf(p), p))
const sapRows = parseZlek50060(buf(zlekPath))
const dispatchRows = parseZrlek51270(buf(zrlekPath), groupCol)

console.log('── 파싱 결과 ──')
console.log(`NPS 검증대상(제주·수거"예"·제품有): ${npsRows.length}건`)
console.log(`ZLEK50060 입고(G/R=Y): ${sapRows.length}건`)
console.log(`ZRLEK51270 배차행: ${dispatchRows.length}건`)
console.log()

// 표본: 각 파일 매칭 키 앞 5건
const sample = (label: string, arr: string[]) =>
  console.log(`  ${label}: ${arr.slice(0, 5).join(', ')}${arr.length > 5 ? ' …' : ''}`)
console.log('── 매칭 키 표본 (정규화) ──')
sample('NPS 배달번호(N)', npsRows.map((r) => r.deliveryNo).filter(Boolean))
sample('ZLEK J Reference', sapRows.map((r) => r.referenceNo).filter(Boolean))
sample('ZLEK I Delivery ', sapRows.map((r) => r.deliveryNo).filter(Boolean))
sample('ZRLEK delivery(P)', dispatchRows.map((r) => r.deliveryNo).filter(Boolean))
console.log()

const { results, summary } = verify(npsRows, sapRows, dispatchRows)

console.log('── 검증 요약 ──')
console.log(`총 ${summary.total} | 정상입고 ${summary.matched} | 타제품등록 ${summary.matchedOther} | 미입고(위배의심) ${summary.notReceived} | 확인불가 ${summary.unknown}`)
console.log()

const notReceived = results.filter((r) => r.status === 'NOT_RECEIVED')
if (notReceived.length) {
  console.log(`── 미입고(위배 의심) 표본 (최대 10건 / 총 ${notReceived.length}) ──`)
  for (const r of notReceived.slice(0, 10)) {
    console.log(`  고객 ${r.customer || '-'} | 배달 ${r.rawDeliveryNo} | ${r.product} | ${r.note ?? ''}`)
  }
}
