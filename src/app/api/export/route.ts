import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import ExcelJS from 'exceljs'

export const runtime = 'nodejs'

const STATUS_LABEL: Record<string, string> = {
  MATCHED: '정상입고',
  MATCHED_OTHER: '타제품등록(정상)',
  NOT_RECEIVED: '미입고(위배의심)',
  UNKNOWN: '확인불가(수동)',
}

/** GET ?batchId=... [&status=NOT_RECEIVED] — 결과 엑셀 다운로드 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams
  const batchId = sp.get('batchId')
  const status = sp.get('status')
  if (!batchId) return NextResponse.json({ error: 'batchId 필요' }, { status: 400 })

  const results = await prisma.verificationResult.findMany({
    where: { batchId, ...(status ? { status } : {}) },
    orderBy: [{ status: 'asc' }, { deliveryNo: 'asc' }],
  })

  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('검증결과')
  ws.columns = [
    { header: '배달번호', key: 'deliveryNo', width: 16 },
    { header: '원본 배달번호', key: 'rawDeliveryNo', width: 16 },
    { header: '수거제품', key: 'product', width: 20 },
    { header: '판정', key: 'statusLabel', width: 18 },
    { header: '매칭 배달번호', key: 'matchedDeliveryNo', width: 16 },
    { header: '비고', key: 'note', width: 44 },
    { header: '수동보정', key: 'manualStatus', width: 14 },
    { header: '수동메모', key: 'manualNote', width: 30 },
  ]
  ws.getRow(1).font = { bold: true }

  for (const r of results) {
    const row = ws.addRow({
      ...r,
      statusLabel: STATUS_LABEL[r.manualStatus ?? r.status] ?? r.status,
    })
    if ((r.manualStatus ?? r.status) === 'NOT_RECEIVED') {
      row.font = { color: { argb: 'FFCC0000' } }
    }
  }

  const buf = await wb.xlsx.writeBuffer()
  const fileName = `폐가전검증_${status ?? '전체'}_${new Date().toISOString().slice(0, 10)}.xlsx`
  return new NextResponse(Buffer.from(buf), {
    headers: {
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`,
    },
  })
}
