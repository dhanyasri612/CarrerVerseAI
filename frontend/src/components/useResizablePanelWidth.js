import { useCallback, useEffect, useState } from "react";

const MIN_PANEL_WIDTH = 340;
const MAX_PANEL_WIDTH = 520;

function clampPanelWidth(width) {
  return Math.min(MAX_PANEL_WIDTH, Math.max(MIN_PANEL_WIDTH, width));
}

export default function useResizablePanelWidth(initialWidth = 390) {
  const [panelWidth, setPanelWidth] = useState(initialWidth);
  const [resizing, setResizing] = useState(false);

  useEffect(() => {
    if (!resizing) return undefined;

    const handlePointerMove = (event) => {
      setPanelWidth(clampPanelWidth(window.innerWidth - event.clientX - 18));
    };
    const stopResizing = () => setResizing(false);

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", stopResizing);
    window.addEventListener("pointercancel", stopResizing);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", stopResizing);
      window.removeEventListener("pointercancel", stopResizing);
    };
  }, [resizing]);

  const onPointerDown = useCallback((event) => {
    event.preventDefault();
    setResizing(true);
  }, []);

  const onKeyDown = useCallback((event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    setPanelWidth((width) => clampPanelWidth(width + (event.key === "ArrowLeft" ? 16 : -16)));
  }, []);

  return { panelWidth, onPointerDown, onKeyDown };
}
