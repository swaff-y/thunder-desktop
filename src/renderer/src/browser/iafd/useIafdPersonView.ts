import { useEffect, useState } from 'react'
import type { BrowserNav } from '../useBrowserNav'
import { iafdCaptureScript, iafdPersonId, parseCapture, parseIafdPerson } from './iafdPerson'
import type { IafdPerson, IafdPersonId } from './iafdPerson'

/**
 * TD-106: the state behind the filtered IAFD person page.
 *
 * Null means "show the page as it is": the URL is not a person page, or the
 * capture failed, or the markup no longer parses, or the navigation was
 * aborted. The view only ever returns data for the person the address bar is
 * on, so a slow response for the previous page can never draw over the next
 * one, and while the next one loads the caller keeps its overlay up so the
 * page's ads never flash.
 */

export type IafdViewState =
  | { kind: 'loading'; showOriginal: () => void }
  | { kind: 'filtered'; person: IafdPerson; showOriginal: () => void }
  | { kind: 'original'; showFiltered: () => void }

export type IafdPersonNav = Pick<
  BrowserNav,
  'url' | 'readyUrl' | 'loading' | 'loadError' | 'runInPage'
>

/** Settled outcome for one person. `person` is null when the page fell back. */
interface Loaded {
  personId: IafdPersonId
  person: IafdPerson | null
}

/** Which person the "show original" choice was made for. */
interface OriginalChoice {
  personId: IafdPersonId | null
  original: boolean
}

function personFrom(value: unknown, requested: IafdPersonId): IafdPerson | null {
  const capture = parseCapture(value)
  if (!capture || iafdPersonId(capture.href) !== requested) return null
  return parseIafdPerson(capture)
}

export function useIafdPersonView(nav: IafdPersonNav): IafdViewState | null {
  const { url, readyUrl, loading, loadError, runInPage } = nav
  const [loaded, setLoaded] = useState<Loaded | null>(null)

  const currentId = iafdPersonId(url)
  const readyId = readyUrl === null ? null : iafdPersonId(readyUrl)

  // The choice belongs to one visit: a new person id, including Back to the
  // previous person, starts filtered again.
  const [choice, setChoice] = useState<OriginalChoice>({ personId: currentId, original: false })
  if (choice.personId !== currentId) setChoice({ personId: currentId, original: false })
  const original = choice.personId === currentId && choice.original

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
  // The navigation stopped without reaching the page it started for.
  if (!loading && readyId !== currentId) return null

  const setOriginal = (value: boolean): void => setChoice({ personId: currentId, original: value })
  if (original) return { kind: 'original', showFiltered: () => setOriginal(false) }

  const showOriginal = (): void => setOriginal(true)
  if (loaded?.personId !== currentId) return { kind: 'loading', showOriginal }
  if (loaded.person === null) return null
  return { kind: 'filtered', person: loaded.person, showOriginal }
}
