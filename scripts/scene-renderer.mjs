// Excalidraw 0.18 exposes no per-element drawing hook. Keep its geometry,
// text, frame clipping and export paths, inserting our materials in paint order.
export function sceneRenderer() {
  return {
    name: 'thinkshaper-scene-renderer',
    transform(code, id) {
      if (id.endsWith('/@excalidraw/excalidraw/dist/dev/index.js')) {
        // SVG topics handle their own hits. Transparent gaps in an unselected tree
        // belong to the canvas so a native selection rectangle can start there.
        const hit = 'hitElement(x, y, element, considerBoundingBox = true) {'
        if (!code.includes(hit)) throw Error('Unsupported Excalidraw hit testing')
        // Regions are painted beneath every object. Keep native pointer-down,
        // drag and pointer-up on the same hit list, even with a selected region.
        const hitListEnd = ').concat(iframeLikes);\n    return elements;'
        const down = 'const pointerDownState = this.initialPointerDownState(event);'
        const select = 'if (this.handleSelectionOnPointerDown(event, pointerDownState)) {'
        const generic = '__publicField(this, "createGenericElementOnPointerDown", (elementType, pointerDownState) => {'
        const title = 'id: this.getFrameNameDOMId(f),'
        const allHits = 'pointerDownState.hit.allHitElements = this.getElementsAtPosition('
        const hitOptions = 'frameNameBound: isFrameLikeElement('
        const pointerMove = 'onPointerMoveFromPointerDownHandler(pointerDownState) {\n    return withBatchedUpdatesThrottled('
        if (![hitListEnd, down, select, generic, title, allHits, hitOptions, pointerMove].every(anchor => code.includes(anchor)))
          throw Error('Unsupported Excalidraw region gestures')
        // Keep the last position before the pointer stops, even when WebKit delivers
        // the entire drag within a frame. Both the marquee and its hits use it.
        code = code.replace(pointerMove, `onPointerMoveFromPointerDownHandler(pointerDownState) {
          const scheduleMove = this.state.activeTool.type === "selection"
            ? fn => throttleRAF(withBatchedUpdates(fn), {trailing: true})
            : withBatchedUpdatesThrottled;
          return scheduleMove(`)
        code = code.replaceAll(hitOptions,
          'solidRegion: this.state.activeTool.type === "selection" || this.state.activeTool.type === "frame",\n        ' + hitOptions)
        code = code.replace(hitListEnd, `).concat(iframeLikes);
          if ((this.state.activeTool.type === "selection" || this.state.activeTool.type === "frame") &&
              elements.some(el => el.type === "frame") && elements.some(el => el.type !== "frame")) {
            return elements.filter(el => el.type !== "frame");
          }
          return elements;`)
        // A visible DOM title wins over paper behind its letters. The same
        // pointer just outside the title still hits the paper itself.
        code = code.replace(title, title + '\n            "data-region-title": f.id,')
        code = code.replace(allHits, 'if (!pointerDownState.hit.allHitElements.length) ' + allHits)
        code = code.replace(down, down + `
          const titleId = event.target.dataset?.regionTitle;
          const titledFrame = titleId && this.scene.getElement(titleId);
          if (titledFrame && !titledFrame.locked && ["selection", "frame"].includes(this.state.activeTool.type)) {
            pointerDownState.hit.element = titledFrame;
            pointerDownState.hit.allHitElements = [titledFrame];
          }
          if (this.state.activeTool.type === "frame" && !this.state.viewModeEnabled &&
              (titledFrame || this.getElementAtPosition(pointerDownState.origin.x, pointerDownState.origin.y))) {
            flushSync2(() => this.setActiveTool({type: "selection"}));
          }`)
        // A coalesced move can arrive before React commits the picked object's
        // selection. Settle it on press and only allocate a marquee for blank space.
        code = code.replace(select, `if (this.state.activeTool.type === "selection" &&
          flushSync2(() => this.handleSelectionOnPointerDown(event, pointerDownState))) {`)
        code = code.replace(generic, generic + `
          if (elementType === "selection" && !pointerDownState.withCmdOrCtrl &&
              !this.state.editingLinearElement && (pointerDownState.hit.element ||
              pointerDownState.hit.hasHitCommonBoundingBoxOfSelectedElements || pointerDownState.resize.isResizing)) return;`)
        const drawUI = 'const [normalizedWidth, normalizedHeight] = getNormalizedCanvasDimensions('
        const startUI = code.indexOf('var _renderInteractiveScene = ({')
        const hook = 'var renderTransformHandles = (context, renderConfig, appState, transformHandles, angle) => {'
        if (startUI < 0 || !code.slice(startUI).includes(drawUI) || !code.includes(hook))
          throw Error('Unsupported Excalidraw selection renderer')
        code = code.slice(0,startUI) + code.slice(startUI).replace(drawUI,
          'canvas = globalThis.__thinkshaperRender?.foreground(canvas) ?? canvas;\n  ' + drawUI)
        code = code.replace(hook, hook + '\n globalThis.__thinkshaperRender?.handles(context.canvas, appState, transformHandles);')
        return {
          code:
            code.replace(hit, hit + '\n if(["selection", "frame"].includes(this.state.activeTool.type) && element.customData?.rightoo?.shape?.type === "mindmap" && !this.state.selectedElementIds[element.id]) return false;') +
            '\nexport { redrawTextBoundingBox }; export const arrangeScene = {syncMovedIndices, bringForward: moveOneRight, sendBackward: moveOneLeft, bringToFront: moveAllRight, sendToBack: moveAllLeft};',
          map: null
        }
      }
      if (!id.endsWith('/dist/dev/chunk-3KPV5WBD.js')) return
      function insert(anchor, replacement) {
        if (!code.includes(anchor)) throw Error('Unsupported Excalidraw renderer: ' + anchor)
        code = code.replace(anchor, replacement)
      }
      // The colored face is a drag surface. Other tools (e.g. the eraser)
      // retain their original outline hits on a frame.
      const inside = 'frameNameBound = null\n}) => {\n  let hit = shouldTestInside(element) ?'
      insert(inside, `frameNameBound = null, solidRegion = false
        }) => {
          let hit = (shouldTestInside(element) || solidRegion && element.type === "frame" && element.opacity > 0) ?`)
      // Use crossing selection for canvas objects. A tree's transparent bounding
      // box must remain pass-through so individual visible topics can be picked.
      const fullyInside = 'selectionX1 <= elementX1 && selectionY1 <= elementY1 && selectionX2 >= elementX2 && selectionY2 >= elementY2'
      insert(fullyInside, `(selection.type === "selection" && (element.customData?.rightoo?.shape?.type !== "mindmap" || element.customData.rightoo.shape.props.topics.length === 1)
        ? selectionX1 <= elementX2 && selectionY1 <= elementY2 && selectionX2 >= elementX1 && selectionY2 >= elementY1
        : ${fullyInside})`)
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
