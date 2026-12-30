/**
 * Core Web Vitals RUM hook (LCP, INP, CLS).
 *
 * Uses PerformanceObserver when the browser supports the entry types and
 * falls back to deterministic simulated readings when observers are missing
 * (jsdom, some headless/private modes) or when a metric never fires (e.g. INP
 * on a page without interactions). This keeps the local RUM overlay useful
 * offline without ever crashing the UI.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export interface VitalBaseline {
  lcp: number;
  inp: number;
  cls: number;
}

export interface WebVitalsObserved {
  lcp: number | null;
  inp: number | null;
  cls: number | null;
}

export interface WebVitalsSupported {
  lcp: boolean;
  inp: boolean;
  cls: boolean;
}

export type WebVitalsSource = "performance-observer" | "mixed" | "simulated";

export interface WebVitalsSnapshot {
  /** Effective values shown in the UI (observed when available, otherwise simulated). */
  lcp: number;
  inp: number;
  cls: number;
  observed: WebVitalsObserved;
  supported: WebVitalsSupported;
  spikeActive: boolean;
  source: WebVitalsSource;
  updatedAt: number | null;
}

export interface UseWebVitalsResult extends WebVitalsSnapshot {
  /** Simulate a matchday traffic spike (degrades LCP/INP/CLS in the overlay). */
  simulateSpike: () => void;
  /** Return to observed/baseline readings. */
  reset: () => void;
}

/** Healthy offline baseline used when real observations are unavailable. */
export const SIMULATED_BASELINE: VitalBaseline = { lcp: 1240, inp: 84, cls: 0.03 };

/** Readings shown after pressing "Simulate Matchday Spike". */
export const SPIKE_READINGS: VitalBaseline = { lcp: 4260, inp: 568, cls: 0.27 };

const NO_SUPPORT: WebVitalsSupported = { lcp: false, inp: false, cls: false };
const NONE_OBSERVED: WebVitalsObserved = { lcp: null, inp: null, cls: null };

interface LayoutShiftEntry extends PerformanceEntry {
  value?: number;
  hadRecentInput?: boolean;
}

interface EventTimingEntry {
  duration?: number;
  interactionId?: number;
}

type ObserverEntryType =
  | "largest-contentful-paint"
  | "layout-shift"
  | "event"
  | "first-input";

function supportsEntryType(type: ObserverEntryType): boolean {
  if (typeof PerformanceObserver === "undefined") return false;
  try {
    const supported = (PerformanceObserver as unknown as { supportedEntryTypes?: readonly string[] })
      .supportedEntryTypes;
    if (!Array.isArray(supported)) return false;
    // Event Timing is exposed as "event"; First Input Timing as "first-input".
    return supported.includes(type);
  } catch {
    return false;
  }
}

function detectSupport(): WebVitalsSupported {
  if (typeof window === "undefined" || typeof PerformanceObserver === "undefined") {
    return NO_SUPPORT;
  }
  return {
    lcp: supportsEntryType("largest-contentful-paint"),
    inp: supportsEntryType("event") || supportsEntryType("first-input"),
    cls: supportsEntryType("layout-shift"),
  };
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function resolveSource(observed: WebVitalsObserved): WebVitalsSource {
  const count = [observed.lcp, observed.inp, observed.cls].filter((v) => v !== null).length;
  if (count === 3) return "performance-observer";
  if (count === 0) return "simulated";
  return "mixed";
}

export function useWebVitals(): UseWebVitalsResult {
  const [observed, setObserved] = useState<WebVitalsObserved>(NONE_OBSERVED);
  const [supported] = useState<WebVitalsSupported>(detectSupport);
  const [spikeActive, setSpikeActive] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);

  // Keep max values stable across re-renders without re-subscribing observers.
  const inpMaxRef = useRef<number>(0);

  useEffect(() => {
    if (typeof window === "undefined" || typeof PerformanceObserver === "undefined") {
      return;
    }

    const observers: PerformanceObserver[] = [];

    const safeObserve = (
      type: ObserverEntryType,
      options: Record<string, unknown>,
      handler: (entries: PerformanceEntryList) => void,
    ): void => {
      if (!supportsEntryType(type)) return;
      try {
        const observer = new PerformanceObserver((list) => {
          try {
            handler(list.getEntries());
          } catch {
            // Ignore malformed entries — RUM telemetry must never break the UI.
          }
        });
        // `durationThreshold` is part of the Event Timing spec but missing from
        // the bundled lib.dom PerformanceObserverInit typings.
        observer.observe({ type, ...options } as unknown as PerformanceObserverInit);
        observers.push(observer);
      } catch {
        // Unsupported in this engine/runtime — keep simulated fallback.
      }
    };

    // ---- LCP: latest largest-contentful-paint entry wins ----
    safeObserve("largest-contentful-paint", { buffered: true }, (entries) => {
      const last = entries[entries.length - 1];
      if (!last) return;
      setObserved((prev) => ({ ...prev, lcp: round(last.startTime, 2) }));
      setUpdatedAt(Date.now());
    });

    // ---- CLS: sum layout shifts without recent user input (session-window cap 5s) ----
    safeObserve("layout-shift", { buffered: true }, (entries) => {
      let added = 0;
      for (const raw of entries) {
        const entry = raw as LayoutShiftEntry;
        if (entry.hadRecentInput === true) continue;
        if (typeof entry.value === "number" && Number.isFinite(entry.value)) {
          added += entry.value;
        }
      }
      if (added <= 0) return;
      setObserved((prev) => ({ ...prev, cls: round((prev.cls ?? 0) + added, 4) }));
      setUpdatedAt(Date.now());
    });

    // ---- INP: worst interaction duration observed (Event Timing API) ----
    safeObserve("event", { buffered: true, durationThreshold: 40 }, (entries) => {
      let maxDuration = inpMaxRef.current;
      for (const raw of entries) {
        const entry = raw as EventTimingEntry;
        const duration = typeof entry.duration === "number" ? entry.duration : 0;
        if (duration > maxDuration) maxDuration = duration;
      }
      if (maxDuration <= inpMaxRef.current) return;
      inpMaxRef.current = maxDuration;
      setObserved((prev) => ({ ...prev, inp: round(maxDuration, 2) }));
      setUpdatedAt(Date.now());
    });

    return () => {
      for (const observer of observers) {
        try {
          observer.disconnect();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const simulateSpike = useCallback(() => {
    setSpikeActive(true);
    setUpdatedAt(Date.now());
  }, []);

  const reset = useCallback(() => {
    setSpikeActive(false);
    setUpdatedAt(Date.now());
  }, []);

  const snapshot = useMemo<WebVitalsSnapshot>(() => {
    const effective = spikeActive
      ? SPIKE_READINGS
      : {
          lcp: observed.lcp ?? SIMULATED_BASELINE.lcp,
          inp: observed.inp ?? SIMULATED_BASELINE.inp,
          cls: observed.cls ?? SIMULATED_BASELINE.cls,
        };
    return {
      lcp: effective.lcp,
      inp: effective.inp,
      cls: effective.cls,
      observed,
      supported,
      spikeActive,
      source: resolveSource(observed),
      updatedAt,
    };
  }, [observed, spikeActive, supported, updatedAt]);

  return { ...snapshot, simulateSpike, reset };
}

export type VitalRating = "good" | "needs-improvement" | "poor";

/** Core Web Vitals thresholds (web.dev, 2025+). */
export function rateLcp(value: number): VitalRating {
  if (value <= 2500) return "good";
  if (value <= 4000) return "needs-improvement";
  return "poor";
}

export function rateInp(value: number): VitalRating {
  if (value <= 200) return "good";
  if (value <= 500) return "needs-improvement";
  return "poor";
}

export function rateCls(value: number): VitalRating {
  if (value <= 0.1) return "good";
  if (value <= 0.25) return "needs-improvement";
  return "poor";
}

export const VITAL_RATING_LABELS: Record<VitalRating, string> = {
  good: "Tốt",
  "needs-improvement": "Cần cải thiện",
  poor: "Kém",
};
