/**
 * 도메인 로직 검증 (CLAUDE.md 2단계)
 * 실행: node --experimental-strip-types scripts/testVerify.ts
 */
import { verify } from '../src/lib/verifyEngine.ts'
import { normalizeDeliveryNo, colToIndex } from '../src/lib/excelParser.ts'

let failed = 0
function expect(name: string, actual: unknown, want: unknown) {
  const ok = actual === want
  if (!ok) failed++
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name} → ${String(actual)} (기대: ${String(want)})`)
}

// 열 인덱스
expect('colToIndex E=4', colToIndex('E'), 4)
expect('colToIndex N=13', colToIndex('N'), 13)
expect('colToIndex I=8', colToIndex('I'), 8)
expect('colToIndex J=9', colToIndex('J'), 9)
expect('colToIndex P=15', colToIndex('P'), 15)
expect('colToIndex AX=49', colToIndex('AX'), 49)
expect('colToIndex AY=50', colToIndex('AY'), 50)

// 정규화 (SAP zero-padding)
expect('normalize 0080123456', normalizeDeliveryNo('0080123456'), '80123456')
expect('normalize " 80123456 "', normalizeDeliveryNo(' 80123456 '), '80123456')
expect('normalize 빈값', normalizeDeliveryNo(''), '')

// 매칭 시나리오
const nps = [
  { deliveryNo: '100', rawDeliveryNo: '0000000100', collectYn: '예', product: '냉장고', sourceFile: 't', rowNo: 2 }, // 직접 매칭
  { deliveryNo: '200', rawDeliveryNo: '200', collectYn: '예', product: '세탁기', sourceFile: 't', rowNo: 3 }, // 타제품 매칭
  { deliveryNo: '300', rawDeliveryNo: '300', collectYn: '예', product: 'TV', sourceFile: 't', rowNo: 4 }, // 미입고
  { deliveryNo: '', rawDeliveryNo: '', collectYn: '예', product: '에어컨', sourceFile: 't', rowNo: 5 }, // UNKNOWN
]
// ZLEK50060: I열 Delivery(608…)은 입고문서 자체번호, J열 Reference(734…)가 NPS 매칭 키.
// 아래 deliveryNo(I)는 NPS와 안 겹치고, referenceNo(J)로만 매칭되어야 함.
const sap = [
  { deliveryNo: '6080001', rawDeliveryNo: '6080001', referenceNo: '100', rawReferenceNo: '0000000100', grStatus: 'Y', rowNo: 2 }, // J=100 → 직접 매칭
  { deliveryNo: '6080002', rawDeliveryNo: '6080002', referenceNo: '201', rawReferenceNo: '201', grStatus: 'Y', rowNo: 3 }, // J=201 → 고객B 타제품
]
const dispatch = [
  { deliveryNo: '200', rawDeliveryNo: '200', groupKey: '고객B', rowNo: 2 },
  { deliveryNo: '201', rawDeliveryNo: '201', groupKey: '고객B', rowNo: 3 },
  { deliveryNo: '300', rawDeliveryNo: '300', groupKey: '고객C', rowNo: 4 },
]

const { results, summary } = verify(nps, sap, dispatch)
expect('직접입고 → MATCHED', results[0].status, 'MATCHED')
expect('타제품입고 → MATCHED_OTHER', results[1].status, 'MATCHED_OTHER')
expect('타제품 매칭번호 = 201', results[1].matchedDeliveryNo, '201')
expect('미입고 → NOT_RECEIVED', results[2].status, 'NOT_RECEIVED')
expect('번호누락 → UNKNOWN', results[3].status, 'UNKNOWN')
expect('summary.notReceived = 1', summary.notReceived, 1)

console.log(failed === 0 ? '\n✔ 전체 통과' : `\n✘ ${failed}건 실패`)
process.exit(failed === 0 ? 0 : 1)
