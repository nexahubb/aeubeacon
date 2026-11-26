import { useEffect, useRef, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
} from 'motion/react';

interface ClickRipple {
  id: number;
  x: number;
  y: number;
  interactive: boolean;
}

export function CursorFollower() {
  const prefersReducedMotion = useReducedMotion();
  const [enabled, setEnabled] = useState(false);
  const [visible, setVisible] = useState(false);
  const [isInteractive, setIsInteractive] = useState(false);
  const [isPressed, setIsPressed] = useState(false);
  const [ripples, setRipples] = useState<ClickRipple[]>([]);
  const nextIdRef = useRef(1);

  const rawX = useMotionValue(-200);
  const rawY = useMotionValue(-200);

  // Soft trailing ambient glow
  const glowX = useSpring(rawX, { stiffness: 150, damping: 26, mass: 0.7 });
  const glowY = useSpring(rawY, { stiffness: 150, damping: 26, mass: 0.7 });

  // Crisp inner beacon halo
  const ringX = useSpring(rawX, { stiffness: 420, damping: 34, mass: 0.35 });
  const ringY = useSpring(rawY, { stiffness: 420, damping: 34, mass: 0.35 });

  useEffect(() => {
    if (typeof window === 'undefined' || prefersReducedMotion) {
      setEnabled(false);
      return;
    }

    const mediaQuery = window.matchMedia('(pointer: fine)');
    const updatePointerSupport = () => setEnabled(mediaQuery.matches);
    updatePointerSupport();

    mediaQuery.addEventListener('change', updatePointerSupport);
    return () => mediaQuery.removeEventListener('change', updatePointerSupport);
  }, [prefersReducedMotion]);

  useEffect(() => {
    if (!enabled) return;

    const isTargetInteractive = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      return Boolean(
        el?.closest('a, button, input, select, textarea, [role="button"], [role="tab"]')
      );
    };

    const handleMouseMove = (e: MouseEvent) => {
      rawX.set(e.clientX);
      rawY.set(e.clientY);
      setVisible(true);
      setIsInteractive(isTargetInteractive(e.target));
    };

    const handleMouseDown = (e: MouseEvent) => {
      rawX.set(e.clientX);
      rawY.set(e.clientY);
      setVisible(true);
      setIsPressed(true);
      const interactive = isTargetInteractive(e.target);
      setIsInteractive(interactive);

      const id = nextIdRef.current++;
      setRipples((prev) => [
        ...prev.slice(-3),
        { id, x: e.clientX, y: e.clientY, interactive },
      ]);
    };

    const handleMouseUp = () => {
      setIsPressed(false);
    };

    const handleMouseLeave = () => {
      setVisible(false);
      setIsPressed(false);
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    window.addEventListener('mousedown', handleMouseDown, { passive: true });
    window.addEventListener('mouseup', handleMouseUp, { passive: true });
    document.addEventListener('mouseleave', handleMouseLeave);

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('mouseup', handleMouseUp);
      document.removeEventListener('mouseleave', handleMouseLeave);
    };
  }, [enabled, rawX, rawY]);

  if (!enabled) return null;

  const ringScale = isPressed ? 0.76 : isInteractive ? 1.45 : 1;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50 overflow-hidden"
    >
      {/* Gentle ambient glow */}
      <motion.div
        style={{
          x: glowX,
          y: glowY,
          translateX: '-50%',
          translateY: '-50%',
          background:
            'radial-gradient(circle, rgba(59,130,246,0.18) 0%, rgba(20,184,166,0.10) 42%, transparent 72%)',
        }}
        animate={{
          opacity: visible ? (isInteractive ? 0.95 : 0.7) : 0,
          scale: isPressed ? 0.94 : isInteractive ? 1.18 : 1,
        }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className="absolute top-0 left-0 w-72 h-72 rounded-full blur-2xl will-change-transform"
      />

      {/* Subtle inner beacon ring with tactile press compression */}
      <motion.div
        style={{
          x: ringX,
          y: ringY,
          translateX: '-50%',
          translateY: '-50%',
        }}
        animate={{
          opacity: visible ? (isPressed ? 0.95 : isInteractive ? 0.85 : 0.45) : 0,
          scale: ringScale,
        }}
        transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
        className="absolute top-0 left-0 w-7 h-7 rounded-full border border-blue-400/50 bg-teal-400/5 shadow-[0_0_16px_rgba(59,130,246,0.28)] will-change-transform"
      />

      {/* Click ripple bursts anywhere on the page */}
      <AnimatePresence>
        {ripples.map((ripple) => (
          <motion.div
            key={ripple.id}
            style={{ left: ripple.x, top: ripple.y }}
            initial={{ opacity: 0.85 }}
            animate={{ opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
            onAnimationComplete={() => {
              setRipples((prev) => prev.filter((item) => item.id !== ripple.id));
            }}
            className="absolute -translate-x-1/2 -translate-y-1/2"
          >
            <motion.span
              initial={{ scale: 0.25, opacity: 0.8 }}
              animate={{ scale: ripple.interactive ? 2.5 : 2.1, opacity: 0 }}
              transition={{ duration: 0.52, ease: [0.16, 1, 0.3, 1] }}
              className={`block w-8 h-8 rounded-full border ${
                ripple.interactive
                  ? 'border-teal-400/80 bg-teal-400/15'
                  : 'border-blue-400/70 bg-blue-400/10'
              }`}
            />
            <motion.span
              initial={{ scale: 0.4, opacity: 0.9 }}
              animate={{ scale: 1.5, opacity: 0 }}
              transition={{ duration: 0.32, ease: 'easeOut' }}
              className="absolute inset-0 m-auto w-2 h-2 rounded-full bg-teal-300/80"
            />
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

