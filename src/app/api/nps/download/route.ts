import { NextRequest, NextResponse } from 'next/server'
import { downloadNpsFiles } from '@/lib/npsDownloader'
import { promises as fs } from 'fs'
import path from 'path'

export const runtime = 'nodejs'
export const maxDuration = 300

const UPLOAD_DIR = path.join(process.cwd(), 'uploads', 'nps-auto')

/** POST { id, pw } → NPS 사이트 로그인 후 엑셀 전부 다운로드, 서버 저장 */
export async function POST(req: NextRequest) {
  try {
    const { id, pw } = await req.json()
    if (!id || !pw) {
      return NextResponse.json({ error: 'ID/PW를 입력하세요' }, { status: 400 })
    }

    const files = await downloadNpsFiles(id, pw)

    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const dir = path.join(UPLOAD_DIR, stamp)
    await fs.mkdir(dir, { recursive: true })
    for (const f of files) {
      await fs.writeFile(path.join(dir, f.fileName), f.buffer)
    }

    return NextResponse.json({
      ok: true,
      dirToken: stamp,
      files: files.map((f) => f.fileName),
    })
  } catch (e) {
    const msg = e instanceof Error ? e.message : '다운로드 실패'
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
