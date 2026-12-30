/**
 * Sentry RUM configuration for hw-3.
 *
 * Safety contract:
 *  - The DSN is read ONLY from `import.meta.env.VITE_SENTRY_DSN`.
 *  - `Sentry.init` is always called with `enabled: Boolean(dsn)`, so a missing
 *    DSN turns Sentry into a silent no-op (no network, no crash) while the
 *    local RUM overlay in the UI keeps showing LCP / INP / CLS.
 *  - Nothing is ever hardcoded; `.env.example` holds placeholders only.
 */
import * as Sentry from "@sentry/react";

export interface SentryStatus {
  /** True only when a DSN was provided at build/dev time. */
  enabled: boolean;
  dsnConfigured: boolean;
  environment: string;
  tracesSampleRate: number;
  release: string;
  browserTracing: boolean;
  message: string;
}

const RELEASE = "hw-3-man-dan-fc@1.0.0";
const DEFAULT_TRACES_SAMPLE_RATE = 1.0;

let initialized = false;

const initialStatus: SentryStatus = {
  enabled: false,
  dsnConfigured: false,
  environment: "development",
  tracesSampleRate: DEFAULT_TRACES_SAMPLE_RATE,
  release: RELEASE,
  browserTracing: false,
  message: "Sentry has not been initialised yet; local RUM overlay is active.",
};

let status: SentryStatus = initialStatus;

function parseSampleRate(raw: string | undefined): number {
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    return DEFAULT_TRACES_SAMPLE_RATE;
  }
  return value;
}

/**
 * Initialise Sentry RUM once. Safe to call multiple times and safe when the
 * DSN is absent (offline/dev/test). Never throws.
 */
export function initSentry(): SentryStatus {
  if (initialized) return status;

  const dsn = import.meta.env.VITE_SENTRY_DSN?.trim() || undefined;
  const environment = import.meta.env.VITE_SENTRY_ENVIRONMENT?.trim() || import.meta.env.MODE || "development";
  const tracesSampleRate = parseSampleRate(import.meta.env.VITE_SENTRY_TRACES_SAMPLE_RATE);
  const enabled = Boolean(dsn);

  try {
    Sentry.init({
      enabled: Boolean(dsn),
      dsn,
      environment,
      release: RELEASE,
      tracesSampleRate,
      integrations: [Sentry.browserTracingIntegration()],
      // RUM must never ship credentials, cookies, or headers from the local lab app.
      dataCollection: {
        userInfo: false,
        cookies: false,
        httpHeaders: false,
        urlQueryParams: false,
      },
      beforeSend(event) {
        if (event.request?.headers) {
          delete event.request.headers.authorization;
          delete event.request.headers.cookie;
        }
        return event;
      },
    });
  } catch (error) {
    // Fail soft: a blocked Sentry SDK must never break the tracker UI.
    console.warn("[sentry] RUM disabled because initialisation failed.", error);
  }

  initialized = true;
  status = {
    enabled,
    dsnConfigured: Boolean(dsn),
    environment,
    tracesSampleRate,
    release: RELEASE,
    browserTracing: true,
    message: enabled
      ? `Sentry RUM active → ${environment} (browserTracingIntegration)`
      : "Sentry RUM disabled: VITE_SENTRY_DSN missing. Local RUM overlay still tracks Core Web Vitals.",
  };
  return status;
}

export function getSentryStatus(): SentryStatus {
  return status;
}

export interface SimulatedSpikeResult {
  enabled: boolean;
  messageId: string | null;
  event: string;
  simulatedUsers: number;
  tracedWith: string;
}

/**
 * "Simulate Matchday Spike" action: emits a Sentry message/breadcrumb and a
 * short RUM span (no-op when DSN is missing) to demonstrate observability
 * during a fan-traffic surge after a Man Dan FC defeat.
 */
export function simulateMatchdaySpike(simulatedUsers = 12000): SimulatedSpikeResult {
  const event = "matchday.traffic_spike";
  let messageId: string | null = null;

  try {
    Sentry.addBreadcrumb({
      category: "rum.simulation",
      level: "warning",
      message: `Simulated matchday spike: ${simulatedUsers.toLocaleString("en-US")} concurrent fans`,
      data: { simulatedUsers, enabled: status.enabled },
    });

    if (status.enabled) {
      messageId = Sentry.captureMessage(
        `Man Dan FC matchday traffic spike simulated (${simulatedUsers} fans)`,
        "warning",
      );
      Sentry.startSpan(
        { name: "simulate.matchday.spike", op: "ui.action" },
        (span) => {
          span.setAttribute("simulated_users", simulatedUsers);
        },
      );
    }
  } catch (error) {
    console.warn("[sentry] Failed to record simulated spike.", error);
  }

  return {
    enabled: status.enabled,
    messageId,
    event,
    simulatedUsers,
    tracedWith: status.enabled ? "sentry" : "local-overlay",
  };
}

export { Sentry };
