import { createRoot } from 'react-dom/client'
import { App } from './App'
import './tokens.css'
import './style.css'
Object.assign(window, {
  EXCALIDRAW_ASSET_PATH: new URL(
    import.meta.env.DEV
      ? './node_modules/@excalidraw/excalidraw/dist/prod/'
      : './assets/excalidraw/',
    document.baseURI,
  ).href,
})
if (window.thinkshaperDesktopKey) document.documentElement.dataset.desktop = 'mac'
createRoot(document.getElementById('root')!).render(<App />)
