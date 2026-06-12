/**
 * NPS 사이트 자동 다운로드 (capi.kmaresearch.co.kr)
 *
 * 흐름:
 * 1. 로그인 페이지 GET → 폼 필드/hidden 값 추출
 * 2. ID/PW POST → 세션 쿠키 획득
 * 3. 다운로드 페이지에서 엑셀 링크(날짜별) 전부 수집
 * 4. 순차 다운로드 → Buffer 배열 반환
 *
 * ⚠ 사이트 실제 구조(폼 필드명, 다운로드 페이지 URL)는 최초 실행 시 확인 필요.
 *    구조가 다르면 LOGIN_PATH / DOWNLOAD_PATH / 필드명 휴리스틱을 보정할 것.
 */

const BASE = 'https://capi.kmaresearch.co.kr'
const LOGIN_PATH = '/survey/20230215/page/login.asp'

export interface DownloadedFile {
  fileName: string
  buffer: Buffer
}

/** Set-Cookie 헤더들을 Cookie 헤더 문자열로 병합 */
function mergeCookies(existing: string, res: Response): string {
  const jar = new Map<string, string>()
  for (const part of existing.split('; ').filter(Boolean)) {
    const i = part.indexOf('=')
    if (i > 0) jar.set(part.slice(0, i), part.slice(i + 1))
  }
  const setCookies = res.headers.getSetCookie?.() ?? []
  for (const sc of setCookies) {
    const first = sc.split(';')[0]
    const i = first.indexOf('=')
    if (i > 0) jar.set(first.slice(0, i).trim(), first.slice(i + 1))
  }
  return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ')
}

/** HTML에서 form input 필드 추출 */
function extractFormFields(html: string): { action: string | null; fields: Record<string, string>; idField: string | null; pwField: string | null } {
  const fields: Record<string, string> = {}
  let idField: string | null = null
  let pwField: string | null = null

  const inputRe = /<input\b[^>]*>/gi
  for (const m of html.match(inputRe) ?? []) {
    const name = /name\s*=\s*["']?([^"'\s>]+)/i.exec(m)?.[1]
    if (!name) continue
    const type = (/type\s*=\s*["']?([^"'\s>]+)/i.exec(m)?.[1] ?? 'text').toLowerCase()
    const value = /value\s*=\s*["']([^"']*)["']/i.exec(m)?.[1] ?? ''
    if (type === 'password') {
      pwField = name
    } else if (type === 'text' && !idField && /id|user|login|mem/i.test(name)) {
      idField = name
    } else if (type === 'hidden') {
      fields[name] = value
    }
  }
  // text 필드를 못 찾았으면 첫 번째 text input 사용
  if (!idField) {
    for (const m of html.match(inputRe) ?? []) {
      const type = (/type\s*=\s*["']?([^"'\s>]+)/i.exec(m)?.[1] ?? 'text').toLowerCase()
      const name = /name\s*=\s*["']?([^"'\s>]+)/i.exec(m)?.[1]
      if (type === 'text' && name) { idField = name; break }
    }
  }
  const action = /<form\b[^>]*action\s*=\s*["']?([^"'\s>]+)/i.exec(html)?.[1] ?? null
  return { action, fields, idField, pwField }
}

function resolveUrl(href: string, basePath: string): string {
  if (href.startsWith('http')) return href
  if (href.startsWith('/')) return BASE + href
  const dir = basePath.slice(0, basePath.lastIndexOf('/') + 1)
  return BASE + dir + href
}

/** 로그인 후 다운로드 페이지의 엑셀 파일 전부 다운로드 */
export async function downloadNpsFiles(id: string, pw: string): Promise<DownloadedFile[]> {
  // 1. 로그인 페이지
  const loginPageRes = await fetch(BASE + LOGIN_PATH, { redirect: 'manual' })
  if (!loginPageRes.ok && loginPageRes.status !== 302) {
    throw new Error(`로그인 페이지 접속 실패 (HTTP ${loginPageRes.status})`)
  }
  let cookies = mergeCookies('', loginPageRes)
  const html = await loginPageRes.text()
  const { action, fields, idField, pwField } = extractFormFields(html)
  if (!idField || !pwField) {
    throw new Error('로그인 폼을 찾지 못했습니다. 사이트 구조 확인 필요 (npsDownloader.ts)')
  }

  // 2. 로그인 POST
  const body = new URLSearchParams({ ...fields, [idField]: id, [pwField]: pw })
  const loginUrl = action ? resolveUrl(action, LOGIN_PATH) : BASE + LOGIN_PATH
  const loginRes = await fetch(loginUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Cookie: cookies,
      Referer: BASE + LOGIN_PATH,
    },
    body: body.toString(),
    redirect: 'manual',
  })
  cookies = mergeCookies(cookies, loginRes)

  // 3. 로그인 후 페이지 (302 따라가기)
  let nextUrl = loginRes.headers.get('location')
  let pageHtml: string
  if (nextUrl) {
    const res = await fetch(resolveUrl(nextUrl, LOGIN_PATH), {
      headers: { Cookie: cookies },
      redirect: 'follow',
    })
    cookies = mergeCookies(cookies, res)
    pageHtml = await res.text()
    nextUrl = resolveUrl(nextUrl, LOGIN_PATH)
  } else {
    pageHtml = await loginRes.text()
    nextUrl = loginUrl
  }

  if (/login\.asp/i.test(nextUrl ?? '') && /password|비밀번호|로그인/i.test(pageHtml)) {
    throw new Error('로그인 실패 — ID/PW를 확인하세요')
  }

  // 4. 엑셀 링크 수집 (xls/xlsx 확장자 또는 download 키워드)
  const linkRe = /href\s*=\s*["']([^"']+)["']/gi
  const seen = new Set<string>()
  const excelLinks: string[] = []
  let m: RegExpExecArray | null
  while ((m = linkRe.exec(pageHtml)) !== null) {
    const href = m[1]
    if (/\.(xlsx?|csv)(\?|$)/i.test(href) || /download/i.test(href)) {
      const url = resolveUrl(href, new URL(nextUrl!).pathname)
      if (!seen.has(url)) {
        seen.add(url)
        excelLinks.push(url)
      }
    }
  }
  if (excelLinks.length === 0) {
    throw new Error('다운로드 가능한 엑셀 링크를 찾지 못했습니다. 사이트 구조 확인 필요')
  }

  // 5. 전부 다운로드
  const files: DownloadedFile[] = []
  for (const url of excelLinks) {
    const res = await fetch(url, { headers: { Cookie: cookies, Referer: nextUrl! } })
    if (!res.ok) continue
    const cd = res.headers.get('content-disposition')
    const fnMatch = cd ? /filename\*?=(?:UTF-8'')?["']?([^"';]+)/i.exec(cd) : null
    const fileName = fnMatch
      ? decodeURIComponent(fnMatch[1])
      : decodeURIComponent(url.split('/').pop()?.split('?')[0] ?? 'nps.xlsx')
    files.push({ fileName, buffer: Buffer.from(await res.arrayBuffer()) })
  }
  if (files.length === 0) throw new Error('엑셀 다운로드에 모두 실패했습니다')
  return files
}
