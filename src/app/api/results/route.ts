import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export const runtime = 'nodejs'

/** GET ?batchId=... [&status=NOT_RECEIVED] — 결과 조회. batchId 없으면 최근 배치 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams
  let batchId = sp.get('batchId')
  const status = sp.get('status')

  if (!batchId) {
    const latest = await prisma.analysisBatch.findFirst({
      orderBy: { createdAt: 'desc' },
    })
    if (!latest) return NextResponse.json({ batch: null, results: [] })
    batchId = latest.id
  }

  const batch = await prisma.analysisBatch.findUnique({ where: { id: batchId } })
  if (!batch) return NextResponse.json({ error: '배치 없음' }, { status: 404 })

  const results = await prisma.verificationResult.findMany({
    where: { batchId, ...(status ? { status } : {}) },
    orderBy: [{ status: 'asc' }, { deliveryNo: 'asc' }],
  })

  return NextResponse.json({ batch, results })
}

/** PATCH { id, manualStatus, manualNote } — 수동 보정 */
export async function PATCH(req: NextRequest) {
  const { id, manualStatus, manualNote } = await req.json()
  if (!id) return NextResponse.json({ error: 'id 필요' }, { status: 400 })
  const updated = await prisma.verificationResult.update({
    where: { id },
    data: { manualStatus: manualStatus ?? null, manualNote: manualNote ?? null },
  })
  return NextResponse.json({ ok: true, result: updated })
}
