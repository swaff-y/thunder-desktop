import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import 'bootstrap/dist/css/bootstrap.min.css'
import '@swaff-y/thunder-core/theme.css'
import './theme/bootstrap-overrides.css'
import { bootstrapEnv } from './config/env'
import { bootstrapTheme } from './hooks/useTheme'
import { ThemeProvider } from './components/ThemeProvider'

// Resolve `API_URL` from the main-process settings store before any
// module that captures it at load time (axios baseURL in `client.ts`)
// gets imported. The App tree is dynamic-imported below so its module
// graph evaluates AFTER `bootstrapEnv` has finished mutating `env.ts`.
//
// TD-112: the theme is applied the same way, before mount, so the first paint
// is already in the saved palette.
Promise.all([bootstrapEnv(), bootstrapTheme()]).then(async ([, preference]) => {
  const { default: App } = await import('./App')
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ThemeProvider initialPreference={preference}>
        <App />
      </ThemeProvider>
    </StrictMode>
  )
})
