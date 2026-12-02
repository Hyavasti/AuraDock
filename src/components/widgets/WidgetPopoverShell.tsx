import React, { useLayoutEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { useDockStore } from '../../store/useDockStore';

interface WidgetPopoverShellProps {
  open: boolean;
  title: string;
  subtitle?: string;
  widthClass?: string;
  align?: 'left' | 'center' | 'right';
  allowOverflow?: boolean;
  children: React.ReactNode;
}

export const WidgetPopoverShell: React.FC<WidgetPopoverShellProps> = ({
  open,
  title,
  subtitle,
  widthClass = 'w-72',
  align,
  allowOverflow = false,
  children,
}) => {
  const position = useDockStore((s) => s.settings.position);
  let isHeaderWindow = false;
  try {
    isHeaderWindow = getCurrentWebviewWindow().label === 'header';
  } catch {
    isHeaderWindow = false;
  }
  const baseEdge = isHeaderWindow ? 'top' : position.split('-')[0];
  const alignPart = align ?? (isHeaderWindow ? 'center' : position.split('-')[1]);

  const popoverRef = useRef<HTMLDivElement>(null);
  const [nudgeX, setNudgeX] = useState(0);

  useLayoutEffect(() => {
    if (!open) {
      setNudgeX(0);
      return;
    }
    const raf = requestAnimationFrame(() => {
      const el = popoverRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const margin = 10;
      let shift = 0;
      if (rect.left < margin) {
        shift = margin - rect.left;
      } else if (rect.right > window.innerWidth - margin) {
        shift = window.innerWidth - margin - rect.right;
      }
      if (Math.abs(shift) > 0.5) {
        setNudgeX((prev) => prev + shift);
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [open]);

  const horizontalAlign =
    alignPart === 'left'
      ? 'left-0'
      : alignPart === 'right'
        ? 'right-0'
        : 'left-1/2 -translate-x-1/2';

  const placementClass =
    baseEdge === 'top'
      ? `top-full mt-3 ${horizontalAlign}`
      : baseEdge === 'left'
        ? `left-full ml-3 ${alignPart === 'bottom' ? 'bottom-0' : 'top-0'}`
        : baseEdge === 'right'
          ? `right-full mr-3 ${alignPart === 'bottom' ? 'bottom-0' : 'top-0'}`
          : `bottom-full mb-3 ${horizontalAlign}`;

  const initialOffset =
    baseEdge === 'top'
      ? { opacity: 0, y: -8, scale: 0.97 }
      : baseEdge === 'left'
        ? { opacity: 0, x: -8, scale: 0.97 }
        : baseEdge === 'right'
          ? { opacity: 0, x: 8, scale: 0.97 }
          : { opacity: 0, y: 8, scale: 0.97 };

  const exitOffset =
    baseEdge === 'top'
      ? { opacity: 0, y: -6, scale: 0.98 }
      : baseEdge === 'left'
        ? { opacity: 0, x: -6, scale: 0.98 }
        : baseEdge === 'right'
          ? { opacity: 0, x: 6, scale: 0.98 }
          : { opacity: 0, y: 6, scale: 0.98 };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={popoverRef}
          initial={initialOffset}
          animate={{ opacity: 1, x: nudgeX, y: 0, scale: 1 }}
          exit={exitOffset}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          style={{
            background: 'oklch(0.16 0.015 250 / 0.24)',
            borderColor: 'oklch(1 0 0 / 0.18)',
            color: 'oklch(0.98 0.004 250)',
          }}
          className={`absolute ${placementClass} ${widthClass} rounded-2xl border backdrop-blur-2xl shadow-2xl [text-shadow:0_1px_2px_oklch(0.05_0.01_250_/_0.85)] ${
            allowOverflow ? 'overflow-visible' : 'overflow-hidden'
          } z-50 select-none`}
        >
          <div
            style={{ borderColor: 'var(--divider-hairline, oklch(1 0 0 / 0.08))' }}
            className="flex items-baseline justify-between px-3.5 py-2.5 border-b"
          >
            <span className="text-[12px] font-semibold tracking-tight">{title}</span>
            {subtitle && (
              <span
                style={{ color: 'var(--text-muted, oklch(0.68 0.01 250))' }}
                className="text-[11px] font-mono tabular-nums"
              >
                {subtitle}
              </span>
            )}
          </div>
          <div className="p-3">{children}</div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};