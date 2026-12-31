"use client";

import { useEffect } from "react";
import "./motion.css";

const CARD = ".public-portal .shooting-audience-card";
const MAX_DEGREES = 7;

// Tilts a portal card toward the mouse or finger.
export default function MotionEffects() {
  useEffect(() => {
    let active: HTMLElement | null = null;

    function reset() {
      active?.style.removeProperty("--tilt-x");
      active?.style.removeProperty("--tilt-y");
      active = null;
    }

    function tilt(event: PointerEvent) {
      const card = event.target instanceof Element ? event.target.closest<HTMLElement>(CARD) : null;
      if (card !== active) reset();
      if (!card) return;
      active = card;
      const box = card.getBoundingClientRect();
      const x = (event.clientX - box.left) / box.width - 0.5;
      const y = (event.clientY - box.top) / box.height - 0.5;
      card.style.setProperty("--tilt-x", `${(-y * MAX_DEGREES).toFixed(2)}deg`);
      card.style.setProperty("--tilt-y", `${(x * MAX_DEGREES).toFixed(2)}deg`);
    }

    function release(event: PointerEvent) {
      if (event.pointerType !== "mouse") reset();
    }

    document.addEventListener("pointermove", tilt, { passive: true });
    document.addEventListener("pointerdown", tilt, { passive: true });
    document.addEventListener("pointerup", release, { passive: true });
    document.addEventListener("pointercancel", reset, { passive: true });
    document.documentElement.addEventListener("pointerleave", reset);
    return () => {
      document.removeEventListener("pointermove", tilt);
      document.removeEventListener("pointerdown", tilt);
      document.removeEventListener("pointerup", release);
      document.removeEventListener("pointercancel", reset);
      document.documentElement.removeEventListener("pointerleave", reset);
      reset();
    };
  }, []);

  return null;
}
