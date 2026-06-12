/**
 * 검증 엔진 — 서버 전용
 *
 * 1차: NPS 수거"예" 배달번호 ↔ ZLEK50060(J열 Reference, G/R=Y) → MATCHED
 * 2차: 미매칭 → ZRLEK51270에서 **같은 고객·같은 날(G/I date)** 의 다른 배송(delivery)이
 *      ZLEK50060에 입고돼 있으면 → MATCHED_OTHER (기사가 타제품에 수거 등록)
 * 최종: 둘 다 실패 → NOT_RECEIVED (정도물류 위배 의심)
 * 배달번호 없음 → UNKNOWN (수동 보정)
 *
 * 고객명(customer)은 ZRLEK51270에서 배달번호로 찾아 결과에 함께 출력 → 위배 의심 고객 식별.
 */
import type { NpsRow, SapRow, DispatchRow } from './excelParser'

export type VerifyStatus = 'MATCHED' | 'MATCHED_OTHER' | 'NOT_RECEIVED' | 'UNKNOWN'

export interface VerifyResult {
  deliveryNo: string
  rawDeliveryNo: string
  product: string
  customer: string // ZRLEK51270 고객명 (식별용)
  status: VerifyStatus
  matchedDeliveryNo: string | null
  note: string | null
}

export interface VerifySummary {
  total: number
  matched: number
  matchedOther: number
  notReceived: number
  unknown: number
}

export function verify(
  npsRows: NpsRow[],
  sapRows: SapRow[],
  dispatchRows: DispatchRow[],
): { results: VerifyResult[]; summary: VerifySummary } {
  // 입고 완료(G/R Status=Y) 집합 — I열 Delivery(608…)와 J열 Reference(734…) 모두 포함.
  // NPS 배달번호(734…)는 통상 J열 Reference로 매칭되며, 608·734 번호대는 겹치지 않아 오매칭 없음.
  const sapSet = new Set<string>()
  for (const r of sapRows) {
    if (r.deliveryNo) sapSet.add(r.deliveryNo)
    if (r.referenceNo) sapSet.add(r.referenceNo)
  }

  // ZRLEK51270: delivery → groupKey(고객|날짜), groupKey → delivery[], delivery → customer
  const deliveryToGroup = new Map<string, string>()
  const groupToDeliveries = new Map<string, string[]>()
  const deliveryToCustomer = new Map<string, string>()
  for (const d of dispatchRows) {
    if (d.customer) deliveryToCustomer.set(d.deliveryNo, d.customer)
    if (!d.groupKey) continue
    deliveryToGroup.set(d.deliveryNo, d.groupKey)
    const list = groupToDeliveries.get(d.groupKey) ?? []
    list.push(d.deliveryNo)
    groupToDeliveries.set(d.groupKey, list)
  }

  // groupKey("고객|날짜")에서 날짜만 추출
  const dateOf = (group: string) => group.split('|')[1] ?? ''

  const results: VerifyResult[] = npsRows.map((nps) => {
    const customer = deliveryToCustomer.get(nps.deliveryNo) ?? ''

    // 배달번호 없음 → UNKNOWN
    if (!nps.deliveryNo) {
      return {
        deliveryNo: '',
        rawDeliveryNo: nps.rawDeliveryNo,
        product: nps.product,
        customer,
        status: 'UNKNOWN' as const,
        matchedDeliveryNo: null,
        note: '배달번호 누락/형식 오류 — 수동 확인 필요',
      }
    }

    // 1차: 직접 매칭 (ZLEK50060 입고 존재)
    if (sapSet.has(nps.deliveryNo)) {
      return {
        deliveryNo: nps.deliveryNo,
        rawDeliveryNo: nps.rawDeliveryNo,
        product: nps.product,
        customer,
        status: 'MATCHED' as const,
        matchedDeliveryNo: nps.deliveryNo,
        note: null,
      }
    }

    // 2차: 같은 고객·같은 날 다른 배송(제품)에 입고 잡혔는지
    const group = deliveryToGroup.get(nps.deliveryNo)
    if (group) {
      const siblings = (groupToDeliveries.get(group) ?? []).filter(
        (d) => d !== nps.deliveryNo,
      )
      const hit = siblings.find((d) => sapSet.has(d))
      if (hit) {
        return {
          deliveryNo: nps.deliveryNo,
          rawDeliveryNo: nps.rawDeliveryNo,
          product: nps.product,
          customer,
          status: 'MATCHED_OTHER' as const,
          matchedDeliveryNo: hit,
          note: `${customer || '동일 고객'} ${dateOf(group)} 같은 날 타배송(${hit})에 수거 등록됨`,
        }
      }
    }

    // 최종: 미입고 (위배 의심)
    return {
      deliveryNo: nps.deliveryNo,
      rawDeliveryNo: nps.rawDeliveryNo,
      product: nps.product,
      customer,
      status: 'NOT_RECEIVED' as const,
      matchedDeliveryNo: null,
      note: group
        ? `${customer || '고객'} ${dateOf(group)} — 같은 날 타제품 입고도 없음, 정도물류 위배 의심`
        : customer
          ? `고객 ${customer} — 미입고, 정도물류 위배 의심`
          : '미입고 (배차정보에 고객/날짜 없음) — 위배 의심',
    }
  })

  const summary: VerifySummary = {
    total: results.length,
    matched: results.filter((r) => r.status === 'MATCHED').length,
    matchedOther: results.filter((r) => r.status === 'MATCHED_OTHER').length,
    notReceived: results.filter((r) => r.status === 'NOT_RECEIVED').length,
    unknown: results.filter((r) => r.status === 'UNKNOWN').length,
  }

  return { results, summary }
}
