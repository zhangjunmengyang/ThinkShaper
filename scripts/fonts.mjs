import {cp,mkdir} from 'node:fs/promises'
await mkdir('dist/assets/excalidraw',{recursive:true})
await cp('node_modules/@excalidraw/excalidraw/dist/prod/fonts','dist/assets/excalidraw/fonts',{recursive:true})
