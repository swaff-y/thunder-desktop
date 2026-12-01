import { useEffect, useState } from 'react'
import type { BrowserNav } from '../useBrowserNav'
import { iafdCaptureScript, iafdImageData, iafdPersonId, parseIafdPerson } from './iafdPerson'
import type { IafdImageData, IafdPerson, IafdPersonId } from './iafdPerson'

/**
 * TD-106: the state behind the filtered IAFD person page.
 *
 * Null means "show the page as it is": the URL is not a person page, or the
 * capture failed, or the markup no longer parses. The view only ever returns
 * data for the person the address bar is on, so a slow response for the
 * previous page can never draw over the next one, and while the next one
 * loads the caller keeps its overlay up so the page's ads never flash.
 */

export type IafdViewState =
  | { kind: 'loading' }
  | { kind: 'ready'; person: IafdPerson; showOriginal: boolean; toggle: () => void }

interface Capture {
  href: string
  person: string
  matchups: string | null
  headshot: IafdImageData | null
}

/** Settled outcome for one person. `person` is null when the page fell back. */
interface Loaded {
  personId: IafdPersonId
  person: IafdPerson | null
}

/** `executeJavaScript` hands back whatever the page produced, so check it. */
function toCapture(value: unknown): Capture | null {
  if (typeof value !== 'object' || value === null) return null
  const { href, person, matchups, headshot } = value as Record<string, unknown>
  if (typeof href !== 'string' || typeof person !== 'string') return null
  if (matchups !== null && typeof matchups !== 'string') return null
  if (headshot !== null && typeof headshot !== 'string') return null
  return { href, person, matchups, headshot: iafdImageData(headshot) }
}

function personFrom(value: unknown, requested: IafdPersonId): IafdPerson | null {
  const capture = toCapture(value)
  if (!capture || iafdPersonId(capture.href) !== requested) return null
  return parseIafdPerson(capture.person, capture.matchups, capture.href, capture.headshot)
}

export function useIafdPersonView(nav: BrowserNav): IafdViewState | null {
  const { url, readyUrl, loadError, runInPage } = nav
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [originalFor, setOriginalFor] = useState<IafdPersonId | null>(null)

  const currentId = iafdPersonId(url)
  const readyId = readyUrl === null ? null : iafdPersonId(readyUrl)

  useEffect(() => {
    if (readyId === null) return
    let cancelled = false
    runInPage(iafdCaptureScript(readyId))
      .then((value) => personFrom(value, readyId))
      .catch(() => null)
      .then((person) => {
        if (!cancelled) setLoaded({ personId: readyId, person })
      })
    return () => {
      cancelled = true
    }
  }, [readyId, runInPage])

  if (currentId === null || loadError !== null) return null
  if (loaded?.personId !== currentId) return { kind: 'loading' }
  if (loaded.person === null) return null

  const showOriginal = originalFor === currentId
  return {
    kind: 'ready',
    person: loaded.person,
    showOriginal,
    toggle: () => setOriginalFor(showOriginal ? null : currentId)
  }
}
