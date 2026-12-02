/**
 * TD-106: the IAFD person page as data.
 *
 * The page is mostly ads, so the browser shows a view drawn from this typed
 * result instead of the page's own markup. Everything here is pure: HTML
 * strings in, a typed result out. The strings are parsed with `DOMParser`,
 * which is inert (no script runs, no image loads), and every URL that
 * survives is a branded `IafdUrl`, so nothing off iafd.com or non-http(s)
 * can reach an `href` or `src` downstream.
 */

export type IafdPersonId = string & { readonly __brand: 'IafdPersonId' }
export type IafdUrl = string & { readonly __brand: 'IafdUrl' }
export type IafdImageData = string & { readonly __brand: 'IafdImageData' }

export interface IafdLink {
  text: string
  href: IafdUrl | null
}

export interface IafdVital {
  label: string
  value: string
}

export interface IafdCredit {
  title: IafdLink
  year: string
  distributor: IafdLink
  notes: string
  rev: IafdLink
  formats: IafdLink
}

export interface IafdPairing {
  link: IafdLink
  aka: string | null
}

/** What the guest hands back: the raw pages and the headshot it fetched. */
export interface IafdCapture {
  href: string
  person: string
  matchups: string | null
  headshot: IafdImageData | null
}

export interface IafdPerson {
  name: string
  headshot: { src: IafdImageData; caption: string | null } | null
  vitals: IafdVital[]
  credits: IafdCredit[]
  pairings: IafdPairing[]
}

const IAFD_HOSTS: ReadonlySet<string> = new Set(['iafd.com', 'www.iafd.com'])
const PERSON_PATH = /^\/person\.rme\/id=([^/?#]+)/

function parseUrl(raw: string, base?: string): URL | null {
  try {
    return new URL(raw, base)
  } catch {
    return null
  }
}

/** `raw` as a URL, only when it is http(s) on iafd.com. */
function parseIafdUrl(raw: string, base?: string): URL | null {
  const parsed = parseUrl(raw, base)
  if (!parsed || !IAFD_HOSTS.has(parsed.hostname)) return null
  return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed : null
}

/** The id of an IAFD person page, or null for any other URL. */
export function iafdPersonId(url: string): IafdPersonId | null {
  const parsed = parseIafdUrl(url)
  const id = parsed && PERSON_PATH.exec(parsed.pathname)?.[1]
  return id ? (id as IafdPersonId) : null
}

export function iafdMatchupsUrl(id: IafdPersonId): IafdUrl {
  return `https://www.iafd.com/matchups.rme/id=${encodeURIComponent(id)}` as IafdUrl
}

/** Resolves `raw` against `base`, keeping only http(s) URLs on iafd.com. */
export function iafdUrl(raw: string | null, base: string): IafdUrl | null {
  if (raw === null || raw.trim() === '') return null
  return (parseIafdUrl(raw.trim(), base)?.href as IafdUrl | undefined) ?? null
}

const IMAGE_DATA = /^data:image\/(?:jpeg|png|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/

/** A base64 image data URL of a type the overlay may show, else null. */
export function iafdImageData(raw: unknown): IafdImageData | null {
  return typeof raw === 'string' && IMAGE_DATA.test(raw) ? (raw as IafdImageData) : null
}

/** Text of `el` with each `<br>` as a line break and blank lines dropped. */
function linesOf(el: Element): string[] {
  const copy = el.cloneNode(true) as Element
  for (const br of copy.querySelectorAll('br')) br.replaceWith('\n')
  return (copy.textContent ?? '')
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line !== '')
}

function textOf(el: Element | null | undefined): string {
  return el ? linesOf(el).join(' ') : ''
}

function linkIn(cell: Element, base: string): IafdLink {
  return {
    text: textOf(cell),
    href: iafdUrl(cell.querySelector('a')?.getAttribute('href') ?? null, base)
  }
}

function parseVitals(doc: Document): IafdVital[] {
  const vitals: IafdVital[] = []
  for (const heading of doc.querySelectorAll('p.bioheading')) {
    if (heading.closest('#awards')) continue
    const data = heading.nextElementSibling
    if (!data?.classList.contains('biodata')) continue
    vitals.push({ label: textOf(heading), value: linesOf(data).join('\n') })
  }
  return vitals
}

function parseCredits(doc: Document, base: string): IafdCredit[] {
  const credits: IafdCredit[] = []
  for (const row of doc.querySelectorAll('table#personal tbody tr')) {
    const cells = row.querySelectorAll(':scope > td')
    if (cells.length !== 6) continue
    const [title, year, distributor, notes, rev, formats] = Array.from(cells)
    credits.push({
      title: linkIn(title, base),
      year: textOf(year),
      distributor: linkIn(distributor, base),
      notes: textOf(notes),
      rev: linkIn(rev, base),
      formats: linkIn(formats, base)
    })
  }
  return credits
}

function parsePairings(html: string, base: string): IafdPairing[] {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const pairings: IafdPairing[] = []
  for (const row of doc.querySelectorAll('.row.memlight, .row.memdark')) {
    const name = textOf(row.querySelector('h3.matchuph3'))
    if (name === '') continue
    const akaBlock = row.querySelector('.matchupaka')?.cloneNode(true) as Element | undefined
    akaBlock?.querySelector('ul')?.remove()
    const aka = textOf(akaBlock).replace(/^AKA:\s*/i, '')
    pairings.push({
      link: {
        text: name,
        href: iafdUrl(
          row.querySelector('a[href*="/person.rme/"]')?.getAttribute('href') ?? null,
          base
        )
      },
      aka: aka === '' ? null : aka
    })
  }
  return pairings
}

/** `executeJavaScript` hands back whatever the page produced, so check it. */
export function parseCapture(value: unknown): IafdCapture | null {
  if (typeof value !== 'object' || value === null) return null
  const { href, person, matchups, headshot } = value as Record<string, unknown>
  if (typeof href !== 'string' || typeof person !== 'string') return null
  if (matchups !== null && typeof matchups !== 'string') return null
  if (headshot !== null && typeof headshot !== 'string') return null
  return { href, person, matchups, headshot: iafdImageData(headshot) }
}

/**
 * The headshot is the image the guest fetched itself: IAFD refuses image
 * requests from this app's own session, so the page's `src` is never used.
 *
 * Null when the page yields no headshot, vitals or credits, which is what a
 * markup change on IAFD's side looks like. Pairings alone do not count: they
 * come from a second page and say nothing about the person page itself.
 */
export function parseIafdPerson(capture: IafdCapture): IafdPerson | null {
  const doc = new DOMParser().parseFromString(capture.person, 'text/html')
  const caption = textOf(doc.querySelector('p.headshotcaption'))
  const headshot = capture.headshot && {
    src: capture.headshot,
    caption: caption === '' ? null : caption
  }
  const vitals = parseVitals(doc)
  const credits = parseCredits(doc, capture.href)
  if (!headshot && vitals.length === 0 && credits.length === 0) return null
  return {
    name: textOf(doc.querySelector('h1')),
    headshot,
    vitals,
    credits,
    pairings: capture.matchups === null ? [] : parsePairings(capture.matchups, capture.href)
  }
}

/**
 * Runs inside the guest page, serialised by `iafdCaptureScript`, so it must
 * stay self-contained: no imports, no module-level names. The guest fetches
 * the pages and the headshot itself, so the requests carry its cookies and
 * user agent (IAFD answers 403 to the renderer's own session). `location.href`
 * is re-fetched rather than reading the live DOM because `#personal` is a
 * DataTable whose saved state can hide rows; the headshot is not in the
 * table, so its `src` comes from the live document.
 *
 * A timed-out or failed person fetch rejects the capture. The matchups page
 * and the headshot never reject: any failure is null.
 */
export async function captureInGuest(matchupsUrl: string): Promise<unknown> {
  const timeout = (): AbortSignal => AbortSignal.timeout(15_000)
  const readHeadshot = async (): Promise<string | null> => {
    try {
      const src = document.querySelector<HTMLImageElement>('#headshot img')?.src
      if (!src) return null
      const response = await fetch(src, { signal: timeout() })
      if (!response.ok) return null
      const blob = await response.blob()
      return await new Promise<string | null>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null)
        reader.onerror = () => reject(reader.error)
        reader.readAsDataURL(blob)
      })
    } catch {
      return null
    }
  }
  const [person, matchups, headshot] = await Promise.all([
    fetch(location.href, { signal: timeout() }).then((r) => r.text()),
    fetch(matchupsUrl, { signal: timeout() })
      .then((r) => (r.ok ? r.text() : null))
      .catch(() => null),
    readHeadshot()
  ])
  return { href: location.href, person, matchups, headshot }
}

/** The script for `webview.executeJavaScript`. */
export function iafdCaptureScript(id: IafdPersonId): string {
  return `(${captureInGuest.toString()})(${JSON.stringify(iafdMatchupsUrl(id))})`
}
