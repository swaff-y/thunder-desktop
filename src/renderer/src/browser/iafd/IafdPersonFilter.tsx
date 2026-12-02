import { memo, useId, useRef } from 'react'
import type { MouseEvent } from 'react'
import type { BrowserNav } from '../useBrowserNav'
import type { IafdLink, IafdPerson } from './iafdPerson'
import { useIafdPersonView } from './useIafdPersonView'
import type { IafdPersonNav, IafdViewState } from './useIafdPersonView'

/**
 * TD-106: wraps the embedded webview and, on an IAFD person page, draws the
 * filtered view over it, built from `IafdPerson` rather than the page's
 * markup. Every string goes in as a React text child and every URL is an
 * `IafdUrl`, so nothing from iafd.com can run here. Links navigate the
 * webview underneath, which keeps a clicked title or partner inside the
 * browser (and filtered, when it is a person page).
 *
 * The wrapper around `children` always renders. Re-parenting a webview
 * reloads its page, so the wrapper stays put and only gains `inert` while the
 * overlay covers it, which keeps Tab and keys out of the hidden guest.
 */

type IafdFilterNav = IafdPersonNav & Pick<BrowserNav, 'loadURL'>

interface IafdPersonFilterProps {
  nav: IafdFilterNav
  children: React.ReactNode
}

// Module-level so the style object keeps its identity across renders.
const GUEST_STYLE: React.CSSProperties = { display: 'flex', flex: 1, minWidth: 0 }

interface IafdAnchorProps {
  link: IafdLink
  loadURL: (url: string) => boolean
}

function IafdAnchor({ link, loadURL }: IafdAnchorProps): React.JSX.Element {
  const { href, text } = link
  if (href === null) return <>{text}</>

  function handleClick(event: MouseEvent<HTMLAnchorElement>): void {
    event.preventDefault()
    if (href !== null) loadURL(href)
  }

  // A middle-click fires `auxclick`, not `click`, and would otherwise open
  // the real `href` in a new app window.
  function handleAuxClick(event: MouseEvent<HTMLAnchorElement>): void {
    if (event.button === 1) event.preventDefault()
  }

  return (
    <a href={href} onClick={handleClick} onAuxClick={handleAuxClick}>
      {text}
    </a>
  )
}

interface PersonDetailsProps {
  person: IafdPerson
  loadURL: (url: string) => boolean
}

// Memoised on `person` and `loadURL`: nav ticks re-render the filter, and the
// details are hundreds of rows.
const PersonDetails = memo(function PersonDetails({
  person,
  loadURL
}: PersonDetailsProps): React.JSX.Element {
  const id = useId()
  const vitalsId = `${id}-vitals`
  const creditsId = `${id}-credits`
  const pairingsId = `${id}-pairings`

  return (
    <>
      {person.headshot && (
        <figure className="iafd-headshot">
          <img src={person.headshot.src} alt={`Photo of ${person.name}`} />
          {person.headshot.caption && <figcaption>{person.headshot.caption}</figcaption>}
        </figure>
      )}

      {person.vitals.length > 0 && (
        <section aria-labelledby={vitalsId}>
          <h2 id={vitalsId}>Vital stats</h2>
          <dl className="iafd-vitals">
            {person.vitals.map((vital, index) => (
              <div key={`${vital.label}-${index}`}>
                <dt>{vital.label}</dt>
                <dd>{vital.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {person.credits.length > 0 && (
        <section aria-labelledby={creditsId}>
          <h2 id={creditsId}>Performer credits ({person.credits.length})</h2>
          <div className="iafd-table-scroll">
            <table aria-labelledby={creditsId}>
              <thead>
                <tr>
                  <th scope="col">Movie Title</th>
                  <th scope="col">Year</th>
                  <th scope="col">Distributor</th>
                  <th scope="col">Notes</th>
                  <th scope="col">Rev</th>
                  <th scope="col">Formats</th>
                </tr>
              </thead>
              <tbody>
                {person.credits.map((credit, index) => (
                  <tr key={`${credit.title.href ?? credit.title.text}-${index}`}>
                    <th scope="row">
                      <IafdAnchor link={credit.title} loadURL={loadURL} />
                    </th>
                    <td>{credit.year}</td>
                    <td>
                      <IafdAnchor link={credit.distributor} loadURL={loadURL} />
                    </td>
                    <td>{credit.notes}</td>
                    <td>
                      <IafdAnchor link={credit.rev} loadURL={loadURL} />
                    </td>
                    <td>
                      <IafdAnchor link={credit.formats} loadURL={loadURL} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {person.pairings.length > 0 && (
        <section aria-labelledby={pairingsId}>
          <h2 id={pairingsId}>Scene pairings ({person.pairings.length})</h2>
          <ul className="iafd-pairings">
            {person.pairings.map((pairing, index) => (
              <li key={`${pairing.link.href ?? pairing.link.text}-${index}`}>
                <IafdAnchor link={pairing.link} loadURL={loadURL} />
                {pairing.aka && <p>AKA: {pairing.aka}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
})

interface FilteredViewProps {
  person: IafdPerson
  loadURL: (url: string) => boolean
  toggleRef: (el: HTMLButtonElement | null) => void
  onShowOriginal: () => void
}

function FilteredView({
  person,
  loadURL,
  toggleRef,
  onShowOriginal
}: FilteredViewProps): React.JSX.Element {
  const titleId = useId()
  return (
    <article className="iafd-overlay" aria-labelledby={titleId}>
      <header className="iafd-header">
        <h1 id={titleId}>{person.name}</h1>
        <button type="button" className="iafd-toggle" ref={toggleRef} onClick={onShowOriginal}>
          Show original page
        </button>
      </header>
      <PersonDetails person={person} loadURL={loadURL} />
    </article>
  )
}

export default function IafdPersonFilter({
  nav,
  children
}: IafdPersonFilterProps): React.JSX.Element {
  const view = useIafdPersonView(nav)
  const covered = view !== null && view.kind !== 'original'

  // The toggle that was clicked unmounts as the view swaps, which would drop
  // focus to the body, so the replacement takes it.
  const focusNextToggle = useRef(false)
  function toggleRef(el: HTMLButtonElement | null): void {
    if (el && focusNextToggle.current) {
      focusNextToggle.current = false
      el.focus()
    }
  }
  function swapTo(change: () => void): () => void {
    return () => {
      focusNextToggle.current = true
      change()
    }
  }

  function overlayFor(state: IafdViewState): React.JSX.Element {
    switch (state.kind) {
      case 'loading':
        return (
          <div className="iafd-overlay iafd-loading" role="status">
            Loading filtered view…
            <button
              type="button"
              className="iafd-toggle"
              ref={toggleRef}
              onClick={swapTo(state.showOriginal)}
            >
              Show original page
            </button>
          </div>
        )
      case 'filtered':
        return (
          <FilteredView
            person={state.person}
            loadURL={nav.loadURL}
            toggleRef={toggleRef}
            onShowOriginal={swapTo(state.showOriginal)}
          />
        )
      case 'original':
        return (
          <button
            type="button"
            className="iafd-floating-toggle"
            ref={toggleRef}
            onClick={swapTo(state.showFiltered)}
          >
            Show filtered view
          </button>
        )
    }
  }

  return (
    <>
      <div style={GUEST_STYLE} inert={covered}>
        {children}
      </div>
      {view !== null && overlayFor(view)}
      <style>{`
        .iafd-overlay {
          position: absolute;
          inset: 0;
          z-index: 2;
          overflow: auto;
          padding: var(--space-lg);
          background: var(--color-bg);
          color: var(--color-text);
        }
        .iafd-loading {
          display: flex;
          align-items: center;
          justify-content: center;
          flex-direction: column;
          gap: var(--space-md);
          color: var(--color-text-muted);
        }
        .iafd-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: var(--space-md);
        }
        .iafd-overlay h1 {
          margin: 0;
          font-size: var(--text-h1);
        }
        .iafd-overlay h2 {
          margin: var(--space-xl) 0 var(--space-sm);
          font-size: var(--text-h2);
        }
        .iafd-overlay a {
          color: var(--color-accent);
        }
        .iafd-toggle,
        .iafd-floating-toggle {
          padding: 8px 16px;
          background: var(--color-accent);
          color: var(--color-text-on-accent);
          border: none;
          border-radius: var(--radius-sm);
          font-weight: var(--weight-bold);
          cursor: pointer;
        }
        .iafd-floating-toggle {
          position: absolute;
          top: var(--space-md);
          right: var(--space-md);
          z-index: 2;
          box-shadow: var(--shadow-floating);
        }
        .iafd-headshot {
          margin: var(--space-md) 0 0;
          max-width: 16rem;
        }
        .iafd-headshot img {
          display: block;
          max-width: 100%;
          border-radius: var(--radius-md);
        }
        .iafd-headshot figcaption {
          margin-top: var(--space-xs);
          font-size: var(--text-caption);
          color: var(--color-text-muted);
        }
        .iafd-vitals {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr));
          gap: var(--space-sm) var(--space-lg);
          margin: 0;
        }
        .iafd-vitals dt {
          font-size: var(--text-caption);
          color: var(--color-text-muted);
        }
        .iafd-vitals dd {
          margin: 0;
          white-space: pre-line;
        }
        .iafd-table-scroll {
          overflow-x: auto;
        }
        .iafd-overlay table {
          width: 100%;
          border-collapse: collapse;
          font-size: var(--text-body-sm);
        }
        .iafd-overlay th,
        .iafd-overlay td {
          padding: var(--space-xs) var(--space-sm);
          border-bottom: 1px solid var(--color-border);
          text-align: left;
          vertical-align: top;
        }
        .iafd-overlay tbody th {
          font-weight: var(--weight-regular);
        }
        .iafd-pairings {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(18rem, 1fr));
          gap: var(--space-md);
          margin: 0;
          padding: 0;
          list-style: none;
        }
        .iafd-pairings p {
          margin: 0;
          font-size: var(--text-caption);
          color: var(--color-text-muted);
        }
      `}</style>
    </>
  )
}
