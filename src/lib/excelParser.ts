/**
 * 3종 엑셀 파서
 * - NPS:        E열 센터(제주만), N열 배달번호(734…), AX열 수거여부, AY열 수거제품_1
 * - ZLEK50060:  I열 Delivery(608…) + J열 Reference(734…, 매칭키), N열 G/R Status
 * - ZRLEK51270: P열 delivery(734…) + V열 Customer(2차 동일고객 그룹, 기본값)
 *
 * 매칭 키 번호대: NPS 배달번호 = ZLEK50060 J열 Reference = ZRLEK51270 P열 (모두 734…)
 *
 * xls/xlsx 모두 지원 (SheetJS)
 */
import * as XLSX from 'xlsx'

// 열 문자 → 0-based 인덱스 (A=0, N=13, AX=49, AY=50, I=8, P=15)
export function colToIndex(col: string): number {
  let n = 0
  for (const ch of col.toUpperCase()) {
    n = n * 26 + (ch.charCodeAt(0) - 64)
  }
  return n - 1
}

/** 배달번호 정규화: 공백 제거, 숫자만 추출, 선행 0 제거 (SAP zero-padding 대응) */
export function normalizeDeliveryNo(v: unknown): string {
  if (v === null || v === undefined) return ''
  const digits = String(v).trim().replace(/\D/g, '')
  return digits.replace(/^0+/, '')
}

/** 날짜 키 정규화: Date→YYYY-MM-DD, 그 외는 trim 문자열 (동일 파일 내 동일날짜 그룹핑용) */
export function normalizeDateKey(v: unknown): string {
  if (v === null || v === undefined) return ''
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  return String(v).trim()
}

export interface ParsedRow {
  rowNo: number
  cells: unknown[]
}

/** 버퍼 → 첫 시트의 행 배열 (header 포함, 1-based rowNo) */
export function readSheet(buf: Buffer): ParsedRow[] {
  const wb = XLSX.read(buf, { type: 'buffer' })
  const ws = wb.Sheets[wb.SheetNames[0]]
  const rows: unknown[][] = XLSX.utils.sheet_to_json(ws, {
    header: 1,
    defval: null,
    raw: true,
  })
  return rows.map((cells, i) => ({ rowNo: i + 1, cells }))
}

// ───────────────────────── NPS ─────────────────────────

export interface NpsRow {
  deliveryNo: string
  rawDeliveryNo: string
  collectYn: string
  product: string
  sourceFile: string
  rowNo: number
}

const NPS_COL = {
  center: colToIndex('E'), // 센터 (전국 중 제주만 필터)
  delivery: colToIndex('N'),
  collectYn: colToIndex('AX'),
  product: colToIndex('AY'),
}

// NPS는 전국 데이터 → 제주 센터만 검증 대상
const NPS_CENTER = '제주'

/** NPS 파일 파싱 — 센터="제주" + 수거여부 "예" + 수거제품 존재 건만 반환 */
export function parseNps(buf: Buffer, fileName: string): NpsRow[] {
  const rows = readSheet(buf)
  const out: NpsRow[] = []
  for (const { rowNo, cells } of rows) {
    if (rowNo === 1) continue // 헤더
    const center = String(cells[NPS_COL.center] ?? '').trim()
    if (center !== NPS_CENTER) continue // 제주만
    const collectYn = String(cells[NPS_COL.collectYn] ?? '').trim()
    const product = String(cells[NPS_COL.product] ?? '').trim()
    if (!collectYn.includes('예')) continue
    if (!product || product === 'null') continue
    const raw = String(cells[NPS_COL.delivery] ?? '').trim()
    out.push({
      deliveryNo: normalizeDeliveryNo(raw),
      rawDeliveryNo: raw,
      collectYn,
      product,
      sourceFile: fileName,
      rowNo,
    })
  }
  return out
}

// ─────────────────────── ZLEK50060 ───────────────────────

export interface SapRow {
  deliveryNo: string // I열 Delivery (입고문서 자체번호, 608…) 정규화
  rawDeliveryNo: string
  referenceNo: string // J열 Reference Number (원배송 딜리번호, 734…) 정규화 — NPS 배달번호 매칭 키
  rawReferenceNo: string
  grStatus: string // N열 G/R Status (입고 완료 여부)
  rowNo: number
}

/**
 * ZLEK50060 파싱 — 입고 문서 1행.
 *   I열 Delivery   = 입고문서 자체번호(608…)
 *   J열 Reference  = 원배송 딜리번호(734…) — NPS 배달번호(734…)와 같은 번호대라 실제 매칭 키
 * 실제 입고 완료 판정: N열 G/R Status = "Y" 인 행만 반환.
 *   (delivery가 있어도 G/R Status 공백/GRNN·수량0 행은 미입고이므로 제외 →
 *    해당 NPS 건은 NOT_RECEIVED(위배 의심)로 잡힘)
 */
export function parseZlek50060(buf: Buffer): SapRow[] {
  const delCol = colToIndex('I')
  const refCol = colToIndex('J')
  const grCol = colToIndex('N')
  const rows = readSheet(buf)
  const out: SapRow[] = []
  for (const { rowNo, cells } of rows) {
    if (rowNo === 1) continue
    const grStatus = String(cells[grCol] ?? '').trim()
    if (grStatus.toUpperCase() !== 'Y') continue // 실제 입고 완료 건만
    const rawDel = String(cells[delCol] ?? '').trim()
    const rawRef = String(cells[refCol] ?? '').trim()
    const deliveryNo = normalizeDeliveryNo(rawDel)
    const referenceNo = normalizeDeliveryNo(rawRef)
    if (!deliveryNo && !referenceNo) continue
    out.push({ deliveryNo, rawDeliveryNo: rawDel, referenceNo, rawReferenceNo: rawRef, grStatus, rowNo })
  }
  return out
}

// ─────────────────────── ZRLEK51270 ───────────────────────

export interface DispatchRow {
  deliveryNo: string // P열 delivery (정규화)
  rawDeliveryNo: string
  customer: string // V열 Customer (고객명)
  groupKey: string | null // 2차 묶음키 = 고객 + G/I date (같은 고객·같은 날)
  rowNo: number
}

/**
 * @param groupCol 동일 고객 열 문자 (기본 "V" = Customer)
 * @param dateCol  G/I date 열 문자 (기본 "L") — "같은 날" 판정용
 * 2차 그룹키 = `고객|날짜`. 둘 중 하나라도 없으면 그룹 매칭 제외(null).
 */
export function parseZrlek51270(buf: Buffer, groupCol = 'V', dateCol = 'L'): DispatchRow[] {
  const col = colToIndex('P')
  const cIdx = colToIndex(groupCol)
  const dIdx = colToIndex(dateCol)
  const rows = readSheet(buf)
  const out: DispatchRow[] = []
  for (const { rowNo, cells } of rows) {
    if (rowNo === 1) continue
    const raw = String(cells[col] ?? '').trim()
    const norm = normalizeDeliveryNo(raw)
    if (!norm) continue
    const customer = String(cells[cIdx] ?? '').trim()
    const dateKey = normalizeDateKey(cells[dIdx])
    const groupKey = customer && dateKey ? `${customer}|${dateKey}` : null
    out.push({ deliveryNo: norm, rawDeliveryNo: raw, customer, groupKey, rowNo })
  }
  return out
}
