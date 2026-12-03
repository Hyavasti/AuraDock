import React, { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { AnimatePresence, motion } from "framer-motion";

interface MinimizeFxEvent {
  hwnd: number;
  title: string;
  rect: [number, number, number, number];
}

export const MinimizeOverlay: React.FC = () => {
  const [fx, setFx] = useState<MinimizeFxEvent | null>(null);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let clearTimer: number | null = null;

    void listen<MinimizeFxEvent>("window-minimize-fx", (event) => {
      setFx(event.payload);
      if (clearTimer) window.clearTimeout(clearTimer);
      clearTimer = window.setTimeout(() => setFx(null), 320);
    }).then((fn) => {
      unlisten = fn;
    });

    return () => {
      unlisten?.();
      if (clearTimer) window.clearTimeout(clearTimer);
    };
  }, []);

  return (
    <AnimatePresence>
      {fx && (
        <motion.div
          key={fx.hwnd}
          initial={{
            opacity: 0.55,
            scale: 0.75,
            y: -140,
          }}
          animate={{
            opacity: 0,
            scale: 0.14,
            y: 12,
          }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          style={{
            background: "var(--surface-dock)",
            border: "1px solid oklch(0.92 0.01 250 / 0.22)",
          }}
          className="pointer-events-none fixed bottom-6 left-1/2 z-40 h-20 w-36 -translate-x-1/2 rounded-2xl shadow-2xl backdrop-blur-xl"
        />
      )}
    </AnimatePresence>
  );
};
