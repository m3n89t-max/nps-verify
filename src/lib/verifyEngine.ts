/**
 * 검증 엔진 — 서버 전용
 *
 * 1차: NPS 수거"예" 배달번호 ↔ ZLEK50060 delivery → MATCHED
 * 2차: 미매칭 → ZRLEK51270에서 동일 고객(groupKey)의 다른 delivery가
 *      ZLEK50060에 있으면 → MATCHED_OTHER (기사가 타제품에 수거 등록)
 * 최종: 둘 다 실패 → NOT_RECEIVED (정도물류 위배 의심)
 * 배달번호 없음 → UNKNOWN (수동 보정)
 */
import type { NpsRow, SapRow, DispatchRow } from './excelParser'

export type VerifyStatus = 'MATCHED' | 'MATCHED_OTHER' | 'NOT_RECEIVED' | 'UNKNOWN'

export interface VerifyResult {
  deliveryNo: string
  rawDeliveryNo: string
  product: string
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

  // ZRLEK51270: delivery → groupKey, groupKey → delivery[]
  const deliveryToGroup = new Map<string, string>()
  const groupToDeliveries = new Map<string, string[]>()
  for (const d of dispatchRows) {
    if (!d.groupKey) continue
    deliveryToGroup.set(d.deliveryNo, d.groupKey)
    const list = groupToDeliveries.get(d.groupKey) ?? []
    list.push(d.deliveryNo)
    groupToDeliveries.set(d.groupKey, list)
  }

  const results: VerifyResult[] = npsRows.map((nps) => {
    // 배달번호 없음 → UNKNOWN
    if (!nps.deliveryNo) {
      return {
        deliveryNo: '',
        rawDeliveryNo: nps.rawDeliveryNo,
        product: nps.product,
        status: 'UNKNOWN' as const,
        matchedDeliveryNo: null,
        note: '배달번호 누락/형식 오류 — 수동 확인 필요',
      }
    }

    // 1차: 직접 매칭
    if (sapSet.has(nps.deliveryNo)) {
      return {
        deliveryNo: nps.deliveryNo,
        rawDeliveryNo: nps.rawDeliveryNo,
        product: nps.product,
        status: 'MATCHED' as const,
        matchedDeliveryNo: nps.deliveryNo,
        note: null,
      }
    }

    // 2차: 동일 고객 타제품 매칭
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
          status: 'MATCHED_OTHER' as const,
          matchedDeliveryNo: hit,
          note: `동일 고객(${group}) 타제품(${hit})에 수거 등록됨`,
        }
      }
    }

    // 최종: 미입고
    return {
      deliveryNo: nps.deliveryNo,
      rawDeliveryNo: nps.rawDeliveryNo,
      product: nps.product,
      status: 'NOT_RECEIVED' as const,
      matchedDeliveryNo: null,
      note: group
        ? '동일 고객 전체 제품 미입고 — 정도물류 위배 의심'
        : '미입고 (배차정보에 그룹 키 없음) — 정도물류 위배 의심',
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
