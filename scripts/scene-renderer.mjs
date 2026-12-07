// Excalidraw 0.18 exposes no per-element drawing hook. Keep its geometry,
// text, frame clipping and export paths, inserting our materials in paint order.
export function sceneRenderer() {
  return {
    name: 'thinkshaper-scene-renderer',
    transform(code, id) {
      if (id.endsWith('/@excalidraw/excalidraw/dist/dev/index.js')) {
        return {
          code:
            code +
            '\nexport const arrangeScene = {bringForward: moveOneRight, sendBackward: moveOneLeft, bringToFront: moveAllRight, sendToBack: moveAllLeft};',
          map: null
        }
      }
      if (!id.endsWith('/dist/dev/chunk-3KPV5WBD.js')) return
      function insert(anchor, replacement) {
        if (!code.includes(anchor)) throw Error('Unsupported Excalidraw renderer: ' + anchor)
        code = code.replace(anchor, replacement)
      }
      const start = 'var _renderStaticScene = ({'
      const index = code.indexOf(start)
      const prefix = code.slice(0, index)
      code = code.slice(index)
      insert('const context = bootstrapCanvas(', 'let context = bootstrapCanvas(')
      const layers = 'const groupsToBeAddedToFrame ='
      insert(
        layers,
        `const originalContext = context;
        const chooseLayer = isExporting ? null : globalThis.__thinkshaperRender?.begin(canvas, allElementsMap, context, visibleElements,
          () => _renderStaticScene({canvas,rc,elementsMap,allElementsMap,visibleElements,scale,appState,renderConfig}));
        ` + layers
      )
      const ordinary =
        'visibleElements.filter((el) => !isIframeLikeElement(el)).forEach((element) => {'
      insert(ordinary, ordinary + '\n context = chooseLayer?.(element) || originalContext;')
      // isExporting uses a single canvas, with no per-layer resolver.
      const embeds =
        'visibleElements.filter((el) => isIframeLikeElement(el)).forEach((element) => {'
      insert(
        embeds,
        embeds +
          '\n if (chooseLayer && element.customData?.rightoo?.shape?.meta?.documentCard) return;\n context = chooseLayer?.(element) || originalContext;'
      )
      code = prefix + code
      const draw =
        'var renderElement = (element, elementsMap, allElementsMap, rc, context, renderConfig, appState) => {'
      insert(
        draw,
        draw +
          '\n if(element.type === "rectangle") globalThis.__thinkshaperRender?.paper(element, context, appState);'
      )
      insert(
        'if (isTestEnv()) {\n      node.setAttribute("data-id"',
        'if (isTestEnv() || element2.customData?.thinkshaperPaper) {\n      node.setAttribute("data-id"'
      )
      return { code, map: null }
    }
  }
}
