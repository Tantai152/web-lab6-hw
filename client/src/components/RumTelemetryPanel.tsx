import { useState } from "react";
import { getSentryStatus, simulateMatchdaySpike, type SentryStatus } from "../config/sentry";
import {
  VITAL_RATING_LABELS,
  rateCls,
  rateInp,
  rateLcp,
  useWebVitals,
  type UseWebVitalsResult,
  type VitalRating,
} from "../hooks/useWebVitals";

export interface RumTelemetryPanelProps {
  /** Optional injected vitals for tests/storybook-style previews. */
  vitals?: UseWebVitalsResult;
  /** Optional injected Sentry status; defaults to the live module status. */
  sentryStatus?: SentryStatus;
}

const SIMULATED_FANS = 12_000;

function formatSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(2)} s`;
}

function formatMs(ms: number): string {
  return `${Math.round(ms)} ms`;
}

function formatCls(value: number): string {
  return value.toFixed(2);
}

function originLabel(observed: boolean, spikeActive: boolean): string {
  if (spikeActive) return "Kịch bản Spike";
  return observed ? "PerformanceObserver" : "Giả lập an toàn";
}

function VitalCard(props: {
  id: "lcp" | "inp" | "cls";
  label: string;
  fullName: string;
  value: string;
  threshold: string;
  rating: VitalRating;
  origin: string;
}) {
  const { id, label, fullName, value, threshold, rating, origin } = props;
  const labelId = `vital-${id}-label`;
  return (
    <div className={`vital-card vital-card--${rating}`} role="group" aria-labelledby={labelId}>
      <dt id={labelId}>
        <span className="vital-abbr">{label}</span> <span className="vital-name">{fullName}</span>
      </dt>
      <dd>
        <span className="vital-value" data-testid={`vital-${id}`} data-rating={rating}>
          {value}
        </span>
        <span className="vital-meta">
          <span className={`rating-badge rating-badge--${rating}`}>{VITAL_RATING_LABELS[rating]}</span>
          <span className="vital-origin" data-testid={`vital-${id}-origin`}>
            {origin}
          </span>
        </span>
        <span className="vital-threshold">Ngưỡng “Tốt”: {threshold}</span>
      </dd>
    </div>
  );
}

export function RumTelemetryPanel({ vitals: injectedVitals, sentryStatus }: RumTelemetryPanelProps) {
  const hookVitals = useWebVitals();
  const vitals = injectedVitals ?? hookVitals;
  const status = sentryStatus ?? getSentryStatus();
  const [spikeNote, setSpikeNote] = useState("");

  const lcpRating = rateLcp(vitals.lcp);
  const inpRating = rateInp(vitals.inp);
  const clsRating = rateCls(vitals.cls);

  const sourceText =
    vitals.source === "performance-observer"
      ? "PerformanceObserver (thời gian thực)"
      : vitals.source === "mixed"
        ? "Hỗn hợp: PerformanceObserver + giả lập an toàn"
        : "Giả lập an toàn (jsdom/headless hoặc chưa có tín hiệu quan sát)";

  const handleSpike = () => {
    vitals.simulateSpike();
    const result = simulateMatchdaySpike(SIMULATED_FANS);
    const fans = result.simulatedUsers.toLocaleString("vi-VN");
    setSpikeNote(
      `Đã mô phỏng Matchday Spike: ${fans} CĐV truy cập cùng lúc. RUM span được ghi qua ${
        result.enabled ? "Sentry" : "overlay cục bộ (Sentry đang tắt vì thiếu VITE_SENTRY_DSN)"
      }.`,
    );
  };

  const handleReset = () => {
    vitals.reset();
    setSpikeNote("Đã đặt lại chỉ số RUM về mức quan sát/giả lập cơ bản.");
  };

  return (
    <section className="panel rum-panel" aria-labelledby="rum-heading">
      <p className="eyebrow">Observability · Real User Monitoring</p>
      <h2 id="rum-heading">RUM Telemetry — Sentry &amp; Core Web Vitals</h2>

      <div
        className={`rom-status ${status.enabled ? "rom-status--on" : "rom-status--off"}`}
        data-testid="sentry-status"
        data-enabled={status.enabled ? "true" : "false"}
      >
        <span className={`status-dot ${status.enabled ? "status-dot--on" : "status-dot--off"}`} aria-hidden="true" />
        <div>
          <p className="rom-status__title">
            {status.enabled ? "Sentry RUM đang hoạt động" : "Sentry RUM đang tắt — chế độ offline an toàn"}
          </p>
          <p className="rom-status__detail">{status.message}</p>
        </div>
      </div>

      <p className="helper-text">
        DSN được đọc duy nhất từ <code>import.meta.env.VITE_SENTRY_DSN</code>. Khi thiếu DSN,{" "}
        <code>Sentry.init</code> vẫn chạy với <code>enabled: false</code> và không gửi dữ liệu lên cloud; overlay
        cục bộ bên dưới tiếp tục hiển thị LCP / INP / CLS.
      </p>

      <dl className="vital-grid">
        <VitalCard
          id="lcp"
          label="LCP"
          fullName="Largest Contentful Paint"
          value={formatSeconds(vitals.lcp)}
          threshold="≤ 2.5 s"
          rating={lcpRating}
          origin={originLabel(vitals.observed.lcp !== null, vitals.spikeActive)}
        />
        <VitalCard
          id="inp"
          label="INP"
          fullName="Interaction to Next Paint"
          value={formatMs(vitals.inp)}
          threshold="≤ 200 ms"
          rating={inpRating}
          origin={originLabel(vitals.observed.inp !== null, vitals.spikeActive)}
        />
        <VitalCard
          id="cls"
          label="CLS"
          fullName="Cumulative Layout Shift"
          value={formatCls(vitals.cls)}
          threshold="≤ 0.1"
          rating={clsRating}
          origin={originLabel(vitals.observed.cls !== null, vitals.spikeActive)}
        />
      </dl>

      <p className="vitals-source" data-testid="vitals-source">
        <strong>Nguồn chỉ số:</strong> {sourceText}
        {vitals.spikeActive ? " · đang hiển thị kịch bản Matchday Spike" : ""}
      </p>

      <div className="rum-actions">
        <button
          type="button"
          className="btn btn--primary"
          data-testid="simulate-spike"
          onClick={handleSpike}
        >
          Simulate Matchday Spike
        </button>
        <button type="button" className="btn btn--ghost" data-testid="reset-vitals" onClick={handleReset}>
          Đặt lại chỉ số
        </button>
      </div>

      <p className="spike-status" role="status" aria-live="polite" data-testid="spike-status">
        {spikeNote}
      </p>

      <dl className="rum-meta">
        <div>
          <dt>Môi trường</dt>
          <dd>{status.environment}</dd>
        </div>
        <div>
          <dt>Release</dt>
          <dd>{status.release}</dd>
        </div>
        <div>
          <dt>Traces sample rate</dt>
          <dd>{status.tracesSampleRate}</dd>
        </div>
        <div>
          <dt>Tracing integration</dt>
          <dd>{status.browserTracing ? "browserTracingIntegration()" : "chưa khởi tạo"}</dd>
        </div>
      </dl>
    </section>
  );
}
