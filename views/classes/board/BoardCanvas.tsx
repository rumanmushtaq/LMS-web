"use client";

import { useEffect, useState } from "react";
import { CaptureUpdateAction, Excalidraw, reconcileElements } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import type { OrderedExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { RemoteExcalidrawElement } from "@excalidraw/excalidraw/data/reconcile";
import type { BoardElement } from "@/services/classes";

export interface BoardCanvasProps {
  /** The drawing to open with. */
  initialElements: BoardElement[];
  /** View only: pan and zoom, no drawing. */
  viewMode: boolean;
  /** Called with every shape (deleted ones included) when the drawing changes. */
  onLocalChange?: (elements: readonly BoardElement[]) => void;
  /** Shapes others drew, to merge into this canvas. */
  onRemote?: (listener: (elements: BoardElement[]) => void) => () => void;
}

/**
 * The Excalidraw canvas. Loaded only in the browser (it needs `window`),
 * through next/dynamic, so its large bundle reaches only people who open a
 * board.
 */
export default function BoardCanvas({
  initialElements,
  viewMode,
  onLocalChange,
  onRemote,
}: BoardCanvasProps) {
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null);
  // Read once: later shapes arrive through onRemote.
  const [initialData] = useState(() => ({
    elements: initialElements as unknown as OrderedExcalidrawElement[],
    appState: { viewBackgroundColor: "#ffffff" },
    scrollToContent: true,
  }));

  useEffect(() => {
    if (!api || !onRemote) return;
    return onRemote((remote) => {
      // Excalidraw's own merge: keeps the shape this person is editing
      // right now and puts shapes in the right stacking order.
      const merged = reconcileElements(
        api.getSceneElementsIncludingDeleted(),
        remote as unknown as RemoteExcalidrawElement[],
        api.getAppState(),
      );
      api.updateScene({ elements: merged, captureUpdate: CaptureUpdateAction.NEVER });
    });
  }, [api, onRemote]);

  return (
    <Excalidraw
      excalidrawAPI={setApi}
      initialData={initialData}
      viewModeEnabled={viewMode}
      theme="light"
      onChange={(elements) => onLocalChange?.(elements as unknown as BoardElement[])}
      UIOptions={{
        // Pictures would make every update heavy; the board is for drawing.
        tools: { image: false },
        canvasActions: { loadScene: false, saveToActiveFile: false, toggleTheme: null },
      }}
    />
  );
}
