import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import BrandLoader from './BrandLoader';

const SUCCESS_PULSE_EVENT = 'ekwly:success-pulse';

export function triggerSuccessPulse(label: string) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<{ label: string }>(SUCCESS_PULSE_EVENT, { detail: { label } })
  );
}

export default function SuccessPulse() {
  const [mounted, setMounted] = useState(false);
  const [label, setLabel] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    setMounted(true);
    const onPulse = (e: Event) => {
      const custom = e as CustomEvent<{ label?: string }>;
      setLabel(custom.detail?.label || 'Done');
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => {
        setLabel(null);
        timerRef.current = null;
      }, 780);
    };
    window.addEventListener(SUCCESS_PULSE_EVENT, onPulse);
    return () => {
      window.removeEventListener(SUCCESS_PULSE_EVENT, onPulse);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  if (!mounted || typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {label && (
        <div
          aria-live="polite"
          className="fixed inset-0 z-50 pointer-events-none flex items-center justify-center px-6"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.88, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: -6 }}
            transition={{ type: 'spring', stiffness: 480, damping: 30 }}
            className="glass-panel border-emerald-500/35 rounded-3xl px-7 py-5 shadow-2xl gpu-layer"
          >
            <BrandLoader state="success" label={label} compact />
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}
