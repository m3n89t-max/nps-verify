import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { parseNps, parseZlek50060, parseZrlek51270 } from '@/lib/excelParser'
import { verify } from '@/lib/verifyEngine'
import { promises as fs } from 'fs'
import path from 'path'

export const runtime = 'nodejs'
export const maxDuration = 300

const UPLOAD_DIR = path.join(process.cwd(), 'uploads')

/**
 * POST multipart/form-data
 * - npsFiles: File[] (수동 업로드) 또는 npsDirToken: 자동 다운로드 토큰
 * - sapFile: File (ZLEK50060)
 * - dispatchFile: File (ZRLEK51270)
 * - groupCol: string (동일 고객 묶음 열, 선택)
 */
export async function POST(req: NextRequest) {
  try {
    const form = await req.formData()
    // 2차 동일고객 그룹 열: 기본 V(Customer)
    const groupCol = (form.get('groupCol') as string | null)?.trim() || 'V'

    // ── NPS 파일들 ──
    const npsBuffers: { name: string; buf: Buffer }[] = []
    const npsDirToken = form.get('npsDirToken') as string | null
    if (npsDirToken) {
      const dir = path.join(UPLOAD_DIR, 'nps-auto', path.basename(npsDirToken))
      const names = await fs.readdir(dir)
      for (const name of names) {
        npsBuffers.push({ name, buf: await fs.readFile(path.join(dir, name)) })
      }
    }
    for (const f of form.getAll('npsFiles')) {
      if (f instanceof File && f.size > 0) {
        npsBuffers.push({ name: f.name, buf: Buffer.from(await f.arrayBuffer()) })
      }
    }
    if (npsBuffers.length === 0) {
      return NextResponse.json({ error: 'NPS 엑셀이 없습니다' }, { status: 400 })
    }

    const sapFile = form.get('sapFile')
    const dispatchFile = form.get('dispatchFile')
    if (!(sapFile instanceof File) || !(dispatchFile instanceof File)) {
      return NextResponse.json(
        { error: 'ZLEK50060 / ZRLEK51270 엑셀을 모두 업로드하세요' },
        { status: 400 },
      )
    }
    const sapBuf = Buffer.from(await sapFile.arrayBuffer())
    const dispatchBuf = Buffer.from(await dispatchFile.arrayBuffer())

    // ── 원본 보관 (재현성) ──
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const rawDir = path.join(UPLOAD_DIR, 'raw', stamp)
    await fs.mkdir(rawDir, { recursive: true })
    for (const { name, buf } of npsBuffers) {
      await fs.writeFile(path.join(rawDir, `NPS_${path.basename(name)}`), buf)
    }
    await fs.writeFile(path.join(rawDir, `ZLEK50060_${path.basename(sapFile.name)}`), sapBuf)
    await fs.writeFile(path.join(rawDir, `ZRLEK51270_${path.basename(dispatchFile.name)}`), dispatchBuf)

    // ── 파싱 ──
    const npsRows = npsBuffers.flatMap(({ name, buf }) => parseNps(buf, name))
    const sapRows = parseZlek50060(sapBuf)
    const dispatchRows = parseZrlek51270(dispatchBuf, groupCol)

    // ── 검증 ──
    const { results, summary } = verify(npsRows, sapRows, dispatchRows)

    // ── 저장 ──
    const batch = await prisma.analysisBatch.create({
      data: {
        npsFileNames: npsBuffers.map((f) => f.name).join(','),
        sapFileName: sapFile.name,
        dispatchFileName: dispatchFile.name,
      },
    })
    const CHUNK = 500
    const chunked = <T,>(arr: T[]) =>
      Array.from({ length: Math.ceil(arr.length / CHUNK) }, (_, i) =>
        arr.slice(i * CHUNK, (i + 1) * CHUNK),
      )

    for (const part of chunked(npsRows)) {
      await prisma.npsRecord.createMany({
        data: part.map((r) => ({ batchId: batch.id, ...r })),
      })
    }
    for (const part of chunked(sapRows)) {
      await prisma.sapReceipt.createMany({
        data: part.map((r) => ({
          batchId: batch.id,
          deliveryNo: r.deliveryNo,
          rawDeliveryNo: r.rawDeliveryNo,
          referenceNo: r.referenceNo,
          rawReferenceNo: r.rawReferenceNo,
          rowNo: r.rowNo,
        })),
      })
    }
    for (const part of chunked(dispatchRows)) {
      await prisma.dispatchRecord.createMany({
        data: part.map((r) => ({ batchId: batch.id, ...r })),
      })
    }
    for (const part of chunked(results)) {
      await prisma.verificationResult.createMany({
        data: part.map((r) => ({ batchId: batch.id, ...r })),
      })
    }

    return NextResponse.json({ ok: true, batchId: batch.id, summary })
  } catch (e) {
    const msg = e instanceof Error ? e.message : '분석 실패'
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
