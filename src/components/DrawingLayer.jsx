import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from 'react';
import {
  Canvas,
  PencilBrush,
  Rect,
  Circle,
  Triangle,
  Line,
  Path,
  Polygon,
  Point,
  Color,
} from 'fabric';

function hexWithOpacity(colorStr, opacity) {
  try {
    const c = new Color(colorStr || '#D979A5');
    c.setAlpha(opacity);
    return c.toRgba();
  } catch {
    return colorStr || '#D979A5';
  }
}

function buildArrowPathData(x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const angle = Math.atan2(dy, dx);
  const headLen = Math.min(20, Math.max(10, Math.hypot(dx, dy) * 0.25));
  const a1 = angle - Math.PI / 6;
  const a2 = angle + Math.PI / 6;
  const hx1 = x2 - headLen * Math.cos(a1);
  const hy1 = y2 - headLen * Math.sin(a1);
  const hx2 = x2 - headLen * Math.cos(a2);
  const hy2 = y2 - headLen * Math.sin(a2);
  return `M ${x1} ${y1} L ${x2} ${y2} M ${hx1} ${hy1} L ${x2} ${y2} L ${hx2} ${hy2}`;
}

const SELECTION_STYLE = {
  borderColor: '#D979A5',
  cornerColor: '#D979A5',
  cornerStrokeColor: '#FFF5F9',
  cornerStyle: 'circle',
  cornerSize: 9,
  transparentCorners: false,
  padding: 4,
};

const DrawingLayer = forwardRef(function DrawingLayer(
  {
    pageId,
    initialDrawingJson,
    isDrawMode,
    activeTool,
    strokeColor,
    fillColor,
    brushSize,
    opacity,
    onDrawingChange,
    onHistoryStateChange,
  },
  ref
) {
  const containerRef = useRef(null);
  const canvasElRef = useRef(null);
  const fabricRef = useRef(null);

  const pageIdRef = useRef(pageId);
  pageIdRef.current = pageId;

  const toolStateRef = useRef({
    isDrawMode,
    activeTool,
    strokeColor,
    fillColor,
    brushSize,
    opacity,
  });
  toolStateRef.current = {
    isDrawMode,
    activeTool,
    strokeColor,
    fillColor,
    brushSize,
    opacity,
  };

  const historyRef = useRef([]);
  const historyIdxRef = useRef(-1);
  const isRestoringRef = useRef(false);
  const isLoadingPageRef = useRef(false);
  const loadedPageIdRef = useRef(null);

  const notifyHistory = () => {
    const canvas = fabricRef.current;
    const hasSelection = canvas ? canvas.getActiveObjects().length > 0 : false;
    onHistoryStateChange?.({
      canUndo: historyIdxRef.current > 0,
      canRedo:
        historyIdxRef.current >= 0 &&
        historyIdxRef.current < historyRef.current.length - 1,
      hasSelection,
    });
  };

  const commitSnapshot = () => {
    const canvas = fabricRef.current;
    if (!canvas || isRestoringRef.current || isLoadingPageRef.current) return;

    const jsonObj = canvas.toJSON();
    const serialized = JSON.stringify(jsonObj);

    // Avoid duplicate consecutive snapshots
    if (historyRef.current[historyIdxRef.current] === serialized) {
      notifyHistory();
      return;
    }

    const nextHistory = historyRef.current.slice(0, historyIdxRef.current + 1);
    nextHistory.push(serialized);
    if (nextHistory.length > 45) {
      nextHistory.shift();
    }
    historyRef.current = nextHistory;
    historyIdxRef.current = nextHistory.length - 1;

    notifyHistory();
    onDrawingChange?.(pageIdRef.current, jsonObj);
  };

  useImperativeHandle(ref, () => ({
    async undo() {
      const canvas = fabricRef.current;
      if (!canvas || historyIdxRef.current <= 0) return;
      historyIdxRef.current -= 1;
      const snap = JSON.parse(historyRef.current[historyIdxRef.current]);
      isRestoringRef.current = true;
      await canvas.loadFromJSON(snap);
      canvas.requestRenderAll();
      isRestoringRef.current = false;
      notifyHistory();
      onDrawingChange?.(pageIdRef.current, snap);
    },
    async redo() {
      const canvas = fabricRef.current;
      if (
        !canvas ||
        historyIdxRef.current >= historyRef.current.length - 1
      ) {
        return;
      }
      historyIdxRef.current += 1;
      const snap = JSON.parse(historyRef.current[historyIdxRef.current]);
      isRestoringRef.current = true;
      await canvas.loadFromJSON(snap);
      canvas.requestRenderAll();
      isRestoringRef.current = false;
      notifyHistory();
      onDrawingChange?.(pageIdRef.current, snap);
    },
    deleteSelected() {
      const canvas = fabricRef.current;
      if (!canvas) return;
      const active = canvas.getActiveObjects();
      if (active.length === 0) return;
      active.forEach((obj) => canvas.remove(obj));
      canvas.discardActiveObject();
      canvas.requestRenderAll();
      commitSnapshot();
    },
    clearAll() {
      const canvas = fabricRef.current;
      if (!canvas) return;
      if (canvas.getObjects().length === 0) return;
      canvas.clear();
      canvas.requestRenderAll();
      commitSnapshot();
    },
    applyStyleToSelection(updates) {
      const canvas = fabricRef.current;
      if (!canvas) return;
      const active = canvas.getActiveObjects();
      if (active.length === 0) return;
      active.forEach((obj) => {
        if (updates.strokeColor !== undefined) {
          obj.set('stroke', updates.strokeColor);
        }
        if (updates.fillColor !== undefined && obj.type !== 'line' && obj.type !== 'path') {
          obj.set(
            'fill',
            updates.fillColor ? hexWithOpacity(updates.fillColor, 0.35) : 'transparent'
          );
        }
        if (updates.opacity !== undefined) {
          obj.set('opacity', updates.opacity);
        }
        if (updates.brushSize !== undefined) {
          obj.set('strokeWidth', updates.brushSize);
        }
      });
      canvas.requestRenderAll();
      commitSnapshot();
    },
  }));

  // Initialize Fabric.js Canvas once
  useEffect(() => {
    const el = canvasElRef.current;
    const container = containerRef.current;
    if (!el || !container) return;

    const rect = container.getBoundingClientRect();
    const canvas = new Canvas(el, {
      width: Math.max(300, Math.floor(rect.width)),
      height: Math.max(500, Math.floor(rect.height)),
      selection: true,
      preserveObjectStacking: true,
    });
    fabricRef.current = canvas;

    // Shape drawing & eraser interaction state
    let activeShape = null;
    let startPt = null;
    let freehandPoints = [];
    let isErasing = false;
    let erasedAnything = false;

    const eraseAtPoint = (pointer) => {
      const objs = canvas.getObjects().slice().reverse();
      const hitRadius = Math.max(10, toolStateRef.current.brushSize * 1.4);
      for (const obj of objs) {
        const bound = obj.getBoundingRect();
        const withinPad =
          pointer.x >= bound.left - hitRadius &&
          pointer.x <= bound.left + bound.width + hitRadius &&
          pointer.y >= bound.top - hitRadius &&
          pointer.y <= bound.top + bound.height + hitRadius;
        const pt = new Point(pointer.x, pointer.y);
        if (withinPad && (obj.containsPoint(pt) || bound.width < 16 || bound.height < 16)) {
          canvas.remove(obj);
          erasedAnything = true;
          break;
        }
      }
      if (erasedAnything) {
        canvas.requestRenderAll();
      }
    };

    const handleMouseDown = (opt) => {
      const { activeTool: tool, strokeColor: stroke, fillColor: fill, brushSize: size, opacity: op } =
        toolStateRef.current;

      if (['select', 'pencil', 'pen', 'highlighter'].includes(tool)) {
        return;
      }

      const pointer = canvas.getViewportPoint(opt.e);

      if (tool === 'eraser') {
        isErasing = true;
        erasedAnything = false;
        eraseAtPoint(pointer);
        return;
      }

      startPt = pointer;
      const shapeFill = fill ? hexWithOpacity(fill, Math.min(op, 0.35)) : 'transparent';

      if (tool === 'rect') {
        activeShape = new Rect({
          left: pointer.x,
          top: pointer.y,
          width: 1,
          height: 1,
          originX: 'left',
          originY: 'top',
          fill: shapeFill,
          stroke,
          strokeWidth: size,
          opacity: op,
          rx: 6,
          ry: 6,
          ...SELECTION_STYLE,
        });
        canvas.add(activeShape);
      } else if (tool === 'circle') {
        activeShape = new Circle({
          left: pointer.x,
          top: pointer.y,
          radius: 1,
          originX: 'left',
          originY: 'top',
          fill: shapeFill,
          stroke,
          strokeWidth: size,
          opacity: op,
          ...SELECTION_STYLE,
        });
        canvas.add(activeShape);
      } else if (tool === 'triangle') {
        activeShape = new Triangle({
          left: pointer.x,
          top: pointer.y,
          width: 1,
          height: 1,
          originX: 'left',
          originY: 'top',
          fill: shapeFill,
          stroke,
          strokeWidth: size,
          opacity: op,
          ...SELECTION_STYLE,
        });
        canvas.add(activeShape);
      } else if (tool === 'line') {
        activeShape = new Line([pointer.x, pointer.y, pointer.x, pointer.y], {
          stroke,
          strokeWidth: size,
          opacity: op,
          strokeLineCap: 'round',
          ...SELECTION_STYLE,
        });
        canvas.add(activeShape);
      } else if (tool === 'arrow') {
        activeShape = new Path(
          buildArrowPathData(pointer.x, pointer.y, pointer.x + 1, pointer.y + 1),
          {
            fill: 'transparent',
            stroke,
            strokeWidth: size,
            opacity: op,
            strokeLineCap: 'round',
            strokeLineJoin: 'round',
            ...SELECTION_STYLE,
          }
        );
        canvas.add(activeShape);
      } else if (tool === 'freehand-shape') {
        freehandPoints = [{ x: pointer.x, y: pointer.y }];
        activeShape = new Polygon(freehandPoints, {
          fill: shapeFill,
          stroke,
          strokeWidth: size,
          opacity: op,
          strokeLineJoin: 'round',
          ...SELECTION_STYLE,
        });
        canvas.add(activeShape);
      }
    };

    const handleMouseMove = (opt) => {
      const { activeTool: tool, strokeColor: stroke, fillColor: fill, brushSize: size, opacity: op } =
        toolStateRef.current;
      const pointer = canvas.getViewportPoint(opt.e);

      if (tool === 'eraser' && isErasing) {
        eraseAtPoint(pointer);
        return;
      }

      if (!activeShape || !startPt) return;

      const left = Math.min(startPt.x, pointer.x);
      const top = Math.min(startPt.y, pointer.y);
      const width = Math.abs(pointer.x - startPt.x);
      const height = Math.abs(pointer.y - startPt.y);

      if (tool === 'rect' || tool === 'triangle') {
        activeShape.set({ left, top, width: Math.max(2, width), height: Math.max(2, height) });
      } else if (tool === 'circle') {
        const radius = Math.max(2, Math.max(width, height) / 2);
        activeShape.set({ left, top, radius });
      } else if (tool === 'line') {
        activeShape.set({ x2: pointer.x, y2: pointer.y });
      } else if (tool === 'arrow') {
        canvas.remove(activeShape);
        activeShape = new Path(
          buildArrowPathData(startPt.x, startPt.y, pointer.x, pointer.y),
          {
            fill: 'transparent',
            stroke,
            strokeWidth: size,
            opacity: op,
            strokeLineCap: 'round',
            strokeLineJoin: 'round',
            ...SELECTION_STYLE,
          }
        );
        canvas.add(activeShape);
      } else if (tool === 'freehand-shape') {
        freehandPoints.push({ x: pointer.x, y: pointer.y });
        canvas.remove(activeShape);
        activeShape = new Polygon(freehandPoints, {
          fill: fill ? hexWithOpacity(fill, Math.min(op, 0.35)) : 'transparent',
          stroke,
          strokeWidth: size,
          opacity: op,
          strokeLineJoin: 'round',
          ...SELECTION_STYLE,
        });
        canvas.add(activeShape);
      }

      activeShape.setCoords();
      canvas.requestRenderAll();
    };

    const handleMouseUp = () => {
      if (isErasing) {
        isErasing = false;
        if (erasedAnything) {
          erasedAnything = false;
          commitSnapshot();
        }
        return;
      }

      if (activeShape) {
        activeShape.setCoords();
        activeShape = null;
        startPt = null;
        freehandPoints = [];
        commitSnapshot();
      }
    };

    const handleObjectModified = () => {
      commitSnapshot();
    };

    const handlePathCreated = (opt) => {
      if (opt.path) {
        opt.path.set(SELECTION_STYLE);
      }
      commitSnapshot();
    };

    const handleSelectionChange = () => {
      notifyHistory();
    };

    canvas.on('mouse:down', handleMouseDown);
    canvas.on('mouse:move', handleMouseMove);
    canvas.on('mouse:up', handleMouseUp);
    canvas.on('object:modified', handleObjectModified);
    canvas.on('path:created', handlePathCreated);
    canvas.on('selection:created', handleSelectionChange);
    canvas.on('selection:updated', handleSelectionChange);
    canvas.on('selection:cleared', handleSelectionChange);

    // ResizeObserver keeps Fabric canvas matched to growing/resizing page dimensions
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(220, Math.floor(entry.contentRect.width));
        const h = Math.max(360, Math.floor(entry.contentRect.height));
        if (canvas.getWidth() !== w || canvas.getHeight() !== h) {
          canvas.setDimensions({ width: w, height: h });
          canvas.requestRenderAll();
        }
      }
    });
    observer.observe(container);

    return () => {
      observer.disconnect();
      canvas.dispose();
      fabricRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load drawing JSON whenever pageId or remote drawingJson changes
  useEffect(() => {
    const canvas = fabricRef.current;
    if (!canvas) return;

    const incomingSerialized = initialDrawingJson ? JSON.stringify(initialDrawingJson) : '';
    const currentSerialized =
      historyIdxRef.current >= 0 ? historyRef.current[historyIdxRef.current] : '';
    if (
      pageId === loadedPageIdRef.current &&
      incomingSerialized &&
      incomingSerialized === currentSerialized
    ) {
      return;
    }
    loadedPageIdRef.current = pageId;

    let cancelled = false;
    const loadPageDrawing = async () => {
      isLoadingPageRef.current = true;
      canvas.discardActiveObject();
      canvas.clear();

      if (initialDrawingJson && initialDrawingJson.objects?.length > 0) {
        try {
          await canvas.loadFromJSON(initialDrawingJson);
          if (!cancelled) {
            canvas.getObjects().forEach((o) => o.set(SELECTION_STYLE));
            canvas.requestRenderAll();
          }
        } catch {
          // Ignore malformed drawing JSON gracefully
        }
      }

      if (!cancelled) {
        const initialSnap = JSON.stringify(canvas.toJSON());
        historyRef.current = [initialSnap];
        historyIdxRef.current = 0;
        isLoadingPageRef.current = false;
        notifyHistory();
      }
    };

    loadPageDrawing();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageId, initialDrawingJson]);

  // Configure brush & selection mode when tool/style props change
  useEffect(() => {
    const canvas = fabricRef.current;
    if (!canvas) return;

    const isFreeDraw =
      isDrawMode && ['pencil', 'pen', 'highlighter'].includes(activeTool);

    canvas.isDrawingMode = isFreeDraw;
    canvas.selection = isDrawMode && activeTool === 'select';

    canvas.forEachObject((obj) => {
      obj.selectable = isDrawMode && activeTool === 'select';
      obj.evented = isDrawMode && activeTool === 'select';
    });

    if (isFreeDraw) {
      const brush = new PencilBrush(canvas);
      const effectiveOpacity =
        activeTool === 'highlighter' ? Math.min(opacity, 0.38) : opacity;
      const effectiveWidth =
        activeTool === 'highlighter'
          ? Math.max(12, brushSize * 2.6)
          : activeTool === 'pencil'
          ? Math.max(1, brushSize * 0.8)
          : brushSize;

      brush.color = hexWithOpacity(strokeColor, effectiveOpacity);
      brush.width = effectiveWidth;
      brush.decimate = activeTool === 'pen' ? 2 : 0.4;
      canvas.freeDrawingBrush = brush;
    }

    canvas.requestRenderAll();
  }, [isDrawMode, activeTool, strokeColor, brushSize, opacity]);

  // Delete selected shape via Delete/Backspace when in Draw mode
  useEffect(() => {
    if (!isDrawMode) return;
    const onKeyDown = (e) => {
      if (e.key === 'Delete' || e.key === 'Backspace') {
        const tag = document.activeElement?.tagName?.toLowerCase();
        if (tag === 'input' || tag === 'textarea' || document.activeElement?.isContentEditable) {
          return;
        }
        const canvas = fabricRef.current;
        if (!canvas) return;
        const active = canvas.getActiveObjects();
        if (active.length > 0) {
          e.preventDefault();
          active.forEach((obj) => canvas.remove(obj));
          canvas.discardActiveObject();
          canvas.requestRenderAll();
          commitSnapshot();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDrawMode]);

  return (
    <div
      ref={containerRef}
      className={`pp-drawing-layer ${isDrawMode ? 'is-active' : 'is-passive'} tool-${activeTool}`}
    >
      <canvas ref={canvasElRef} />
    </div>
  );
});

export default DrawingLayer;
