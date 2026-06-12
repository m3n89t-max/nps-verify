/**
 * 3종 엑셀 파서
 * - NPS:        N열 배달번호, AX열 폐가전 수거여부, AY열 폐가전 수거제품_1
 * - ZLEK50060:  I열 delivery
 * - ZRLEK51270: P열 delivery (+ 고객 그룹 열은 설정값)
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

const NPS_COL = { delivery: colToIndex('N'), collectYn: colToIndex('AX'), product: colToIndex('AY') }

/** NPS 파일 파싱 — 수거여부 "예" + 수거제품 존재 건만 반환 */
export function parseNps(buf: Buffer, fileName: string): NpsRow[] {
  const rows = readSheet(buf)
  const out: NpsRow[] = []
  for (const { rowNo, cells } of rows) {
    if (rowNo === 1) continue // 헤더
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
  deliveryNo: string
  rawDeliveryNo: string
  rowNo: number
}

export function parseZlek50060(buf: Buffer): SapRow[] {
  const col = colToIndex('I')
  const rows = readSheet(buf)
  const out: SapRow[] = []
  for (const { rowNo, cells } of rows) {
    if (rowNo === 1) continue
    const raw = String(cells[col] ?? '').trim()
    const norm = normalizeDeliveryNo(raw)
    if (!norm) continue
    out.push({ deliveryNo: norm, rawDeliveryNo: raw, rowNo })
  }
  return out
}

// ─────────────────────── ZRLEK51270 ───────────────────────

export interface DispatchRow {
  deliveryNo: string
  rawDeliveryNo: string
  groupKey: string | null
  rowNo: number
}

/**
 * @param groupCol 동일 고객 묶음 열 문자 (예: "C" = 고객명). 미지정 시 그룹 매칭 생략.
 */
export function parseZrlek51270(buf: Buffer, groupCol?: string): DispatchRow[] {
  const col = colToIndex('P')
  const gIdx = groupCol ? colToIndex(groupCol) : -1
  const rows = readSheet(buf)
  const out: DispatchRow[] = []
  for (const { rowNo, cells } of rows) {
    if (rowNo === 1) continue
    const raw = String(cells[col] ?? '').trim()
    const norm = normalizeDeliveryNo(raw)
    if (!norm) continue
    const groupKey =
      gIdx >= 0 && cells[gIdx] != null && String(cells[gIdx]).trim() !== ''
        ? String(cells[gIdx]).trim()
        : null
    out.push({ deliveryNo: norm, rawDeliveryNo: raw, groupKey, rowNo })
  }
  return out
}
