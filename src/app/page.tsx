'use client'

import { useState, useEffect, useCallback } from 'react'

type VerifyStatus = 'MATCHED' | 'MATCHED_OTHER' | 'NOT_RECEIVED' | 'UNKNOWN'

interface ResultRow {
  id: string
  deliveryNo: string
  rawDeliveryNo: string
  product: string
  customer: string
  status: VerifyStatus
  matchedDeliveryNo: string | null
  note: string | null
  manualStatus: string | null
  manualNote: string | null
}

interface Batch {
  id: string
  createdAt: string
  npsFileNames: string
  sapFileName: string
  dispatchFileName: string
}

const STATUS_META: Record<VerifyStatus, { label: string; cls: string }> = {
  MATCHED: { label: '정상입고', cls: 'bg-green-100 text-green-800' },
  MATCHED_OTHER: { label: '타제품등록', cls: 'bg-blue-100 text-blue-800' },
  NOT_RECEIVED: { label: '미입고(위배의심)', cls: 'bg-red-100 text-red-800' },
  UNKNOWN: { label: '확인불가', cls: 'bg-yellow-100 text-yellow-800' },
}

export default function Home() {
  // NPS 자동 다운로드
  const [npsId, setNpsId] = useState('')
  const [npsPw, setNpsPw] = useState('')
  const [npsDirToken, setNpsDirToken] = useState<string | null>(null)
  const [npsAutoFiles, setNpsAutoFiles] = useState<string[]>([])
  const [downloading, setDownloading] = useState(false)

  // 파일 업로드
  const [npsFiles, setNpsFiles] = useState<FileList | null>(null)
  const [sapFile, setSapFile] = useState<File | null>(null)
  const [dispatchFile, setDispatchFile] = useState<File | null>(null)
  const [groupCol, setGroupCol] = useState('V')

  // 상태
  const [analyzing, setAnalyzing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [batch, setBatch] = useState<Batch | null>(null)
  const [results, setResults] = useState<ResultRow[]>([])
  const [filter, setFilter] = useState<VerifyStatus | 'ALL'>('ALL')

  const loadResults = useCallback(async (batchId?: string) => {
    const res = await fetch(`/api/results${batchId ? `?batchId=${batchId}` : ''}`)
    const data = await res.json()
    if (data.batch) {
      setBatch(data.batch)
      setResults(data.results)
    }
  }, [])

  useEffect(() => {
    loadResults()
  }, [loadResults])

  const handleNpsDownload = async () => {
    setError(null)
    setDownloading(true)
    try {
      const res = await fetch('/api/nps/download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: npsId, pw: npsPw }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setNpsDirToken(data.dirToken)
      setNpsAutoFiles(data.files)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'NPS 다운로드 실패')
    } finally {
      setDownloading(false)
    }
  }

  const handleAnalyze = async () => {
    setError(null)
    if (!sapFile || !dispatchFile) {
      setError('ZLEK50060, ZRLEK51270 엑셀을 업로드하세요')
      return
    }
    if (!npsDirToken && (!npsFiles || npsFiles.length === 0)) {
      setError('NPS 엑셀을 자동 다운로드하거나 직접 업로드하세요')
      return
    }
    setAnalyzing(true)
    try {
      const fd = new FormData()
      if (npsDirToken) fd.append('npsDirToken', npsDirToken)
      if (npsFiles) for (const f of Array.from(npsFiles)) fd.append('npsFiles', f)
      fd.append('sapFile', sapFile)
      fd.append('dispatchFile', dispatchFile)
      if (groupCol) fd.append('groupCol', groupCol)

      const res = await fetch('/api/analyze', { method: 'POST', body: fd })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      await loadResults(data.batchId)
    } catch (e) {
      setError(e instanceof Error ? e.message : '분석 실패')
    } finally {
      setAnalyzing(false)
    }
  }

  const handleManualFix = async (row: ResultRow) => {
    const manualStatus = prompt(
      '수동 보정 상태 입력 (MATCHED / MATCHED_OTHER / NOT_RECEIVED / UNKNOWN, 비우면 해제)',
      row.manualStatus ?? '',
    )
    if (manualStatus === null) return
    const manualNote = prompt('메모 (선택)', row.manualNote ?? '') ?? ''
    await fetch('/api/results', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: row.id,
        manualStatus: manualStatus.trim() || null,
        manualNote: manualNote.trim() || null,
      }),
    })
    await loadResults(batch?.id)
  }

  const effective = (r: ResultRow): VerifyStatus =>
    (r.manualStatus as VerifyStatus) || r.status
  const counts = {
    MATCHED: results.filter((r) => effective(r) === 'MATCHED').length,
    MATCHED_OTHER: results.filter((r) => effective(r) === 'MATCHED_OTHER').length,
    NOT_RECEIVED: results.filter((r) => effective(r) === 'NOT_RECEIVED').length,
    UNKNOWN: results.filter((r) => effective(r) === 'UNKNOWN').length,
  }
  const shown = filter === 'ALL' ? results : results.filter((r) => effective(r) === filter)

  return (
    <main className="mx-auto max-w-6xl p-6 space-y-6">
      <h1 className="text-2xl font-bold">폐가전 회수 검증 (NPS × SAP)</h1>

      {/* 1. NPS 자동 다운로드 */}
      <section className="rounded-lg bg-white p-5 shadow space-y-3">
        <h2 className="font-semibold">① NPS 설문 데이터</h2>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm">
            <span className="block text-gray-600">아이디</span>
            <input
              className="mt-1 rounded border px-2 py-1"
              value={npsId}
              onChange={(e) => setNpsId(e.target.value)}
              autoComplete="off"
            />
          </label>
          <label className="text-sm">
            <span className="block text-gray-600">비밀번호</span>
            <input
              type="password"
              className="mt-1 rounded border px-2 py-1"
              value={npsPw}
              onChange={(e) => setNpsPw(e.target.value)}
              autoComplete="off"
            />
          </label>
          <button
            onClick={handleNpsDownload}
            disabled={downloading || !npsId || !npsPw}
            className="rounded bg-blue-600 px-4 py-1.5 text-white disabled:opacity-40"
          >
            {downloading ? '다운로드 중…' : '자동 다운로드'}
          </button>
          {npsAutoFiles.length > 0 && (
            <span className="text-sm text-green-700">
              ✔ {npsAutoFiles.length}개 파일 다운로드 완료
            </span>
          )}
        </div>
        <div className="text-sm text-gray-600">
          또는 직접 업로드 (날짜별 다수 선택 가능):{' '}
          <input
            type="file"
            multiple
            accept=".xlsx,.xls,.csv"
            onChange={(e) => setNpsFiles(e.target.files)}
          />
        </div>
      </section>

      {/* 2. SAP 엑셀 업로드 */}
      <section className="rounded-lg bg-white p-5 shadow space-y-3">
        <h2 className="font-semibold">② SAP 데이터</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">
            <span className="block text-gray-600">ZLEK50060 (폐가전 입고, J열 Reference·G/R Status=Y)</span>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={(e) => setSapFile(e.target.files?.[0] ?? null)}
            />
          </label>
          <label className="text-sm">
            <span className="block text-gray-600">ZRLEK51270 (배차정보, P열 delivery)</span>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={(e) => setDispatchFile(e.target.files?.[0] ?? null)}
            />
          </label>
        </div>
        <label className="block text-sm">
          <span className="text-gray-600">
            ZRLEK51270 동일 고객 묶음 열 (기본 V — Customer 고객명, 2차 매칭용)
          </span>
          <input
            className="ml-2 w-16 rounded border px-2 py-1 uppercase"
            value={groupCol}
            onChange={(e) => setGroupCol(e.target.value.toUpperCase())}
            maxLength={2}
            placeholder="열"
          />
        </label>
      </section>

      {/* 3. 분석 실행 */}
      <div className="flex items-center gap-4">
        <button
          onClick={handleAnalyze}
          disabled={analyzing}
          className="rounded bg-indigo-600 px-6 py-2 font-semibold text-white disabled:opacity-40"
        >
          {analyzing ? '분석 중…' : '검증 분석 실행'}
        </button>
        {error && <span className="text-sm text-red-600">{error}</span>}
      </div>

      {/* 4. 결과 */}
      {batch && (
        <section className="rounded-lg bg-white p-5 shadow space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">
              ③ 검증 결과{' '}
              <span className="text-sm font-normal text-gray-500">
                ({new Date(batch.createdAt).toLocaleString('ko-KR')})
              </span>
            </h2>
            <div className="flex gap-2">
              <a
                href={`/api/export?batchId=${batch.id}&status=NOT_RECEIVED`}
                className="rounded bg-red-600 px-3 py-1.5 text-sm text-white"
              >
                위배의심 엑셀
              </a>
              <a
                href={`/api/export?batchId=${batch.id}`}
                className="rounded bg-gray-700 px-3 py-1.5 text-sm text-white"
              >
                전체 엑셀
              </a>
            </div>
          </div>

          {/* 요약 카드 */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <button
              onClick={() => setFilter('ALL')}
              className={`rounded border p-3 text-center ${filter === 'ALL' ? 'ring-2 ring-indigo-500' : ''}`}
            >
              <div className="text-xs text-gray-500">전체</div>
              <div className="text-xl font-bold">{results.length}</div>
            </button>
            {(Object.keys(STATUS_META) as VerifyStatus[]).map((s) => (
              <button
                key={s}
                onClick={() => setFilter(s)}
                className={`rounded border p-3 text-center ${filter === s ? 'ring-2 ring-indigo-500' : ''}`}
              >
                <div className="text-xs text-gray-500">{STATUS_META[s].label}</div>
                <div className="text-xl font-bold">{counts[s]}</div>
              </button>
            ))}
          </div>

          {/* 테이블 */}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-gray-50 text-left">
                  <th className="px-2 py-2">고객</th>
                  <th className="px-2 py-2">배달번호</th>
                  <th className="px-2 py-2">수거제품</th>
                  <th className="px-2 py-2">판정</th>
                  <th className="px-2 py-2">매칭번호</th>
                  <th className="px-2 py-2">비고</th>
                  <th className="px-2 py-2">보정</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => {
                  const st = effective(r)
                  return (
                    <tr key={r.id} className="border-b hover:bg-gray-50">
                      <td className="px-2 py-1.5">{r.customer || '—'}</td>
                      <td className="px-2 py-1.5 font-mono">{r.rawDeliveryNo || '—'}</td>
                      <td className="px-2 py-1.5">{r.product}</td>
                      <td className="px-2 py-1.5">
                        <span className={`rounded px-2 py-0.5 text-xs ${STATUS_META[st].cls}`}>
                          {STATUS_META[st].label}
                          {r.manualStatus && ' ✎'}
                        </span>
                      </td>
                      <td className="px-2 py-1.5 font-mono">{r.matchedDeliveryNo ?? ''}</td>
                      <td className="px-2 py-1.5 text-gray-600">
                        {r.manualNote ?? r.note ?? ''}
                      </td>
                      <td className="px-2 py-1.5">
                        <button
                          onClick={() => handleManualFix(r)}
                          className="text-xs text-indigo-600 underline"
                        >
                          수정
                        </button>
                      </td>
                    </tr>
                  )
                })}
                {shown.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-2 py-6 text-center text-gray-400">
                      해당 결과 없음
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </main>
  )
}
