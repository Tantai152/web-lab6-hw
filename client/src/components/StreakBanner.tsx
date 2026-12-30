import type { MatchRecord } from "../data/matchData";
import {
  calculateLosingStreak,
  calculateUnbeatenStreak,
  summarizeForm,
  type MatchOutcome,
} from "../utils/streak";

export interface StreakBannerProps {
  matches: readonly MatchRecord[];
  onAppendResult: (outcome: MatchOutcome) => void;
}

const OUTCOME_LABELS: Record<MatchOutcome, string> = {
  W: "Thắng",
  D: "Hoà",
  L: "Thua",
};

const OUTCOME_FULL_LABELS: Record<MatchOutcome, string> = {
  W: "Thắng (W)",
  D: "Hoà (D)",
  L: "Thua (L)",
};

const DATE_FORMATTER = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

function formatDate(isoDate: string): string {
  const date = new Date(isoDate);
  return Number.isNaN(date.getTime()) ? isoDate : DATE_FORMATTER.format(date);
}

export function StreakBanner({ matches, onAppendResult }: StreakBannerProps) {
  const losingStreak = calculateLosingStreak(matches);
  const unbeatenStreak = calculateUnbeatenStreak(matches);
  const totals = summarizeForm(matches);
  const latest = matches.length > 0 ? matches[matches.length - 1] : undefined;
  const recent = matches.slice(-6);

  let statusMessage: string;
  let statusTone: "danger" | "warning" | "safe";
  if (losingStreak === 0) {
    statusMessage = "Chuỗi thua đã bị cắt! Tinh thần toàn đội đang lên.";
    statusTone = "safe";
  } else if (losingStreak >= 4) {
    statusMessage = `Báo động đỏ: chuỗi thua đã chạm mốc ${losingStreak} trận liên tiếp.`;
    statusTone = "danger";
  } else {
    statusMessage = `Chuỗi thua hiện tại: ${losingStreak} trận. Cần cắt chuỗi ngay trận tới.`;
    statusTone = "warning";
  }

  return (
    <section className="panel streak-panel" aria-labelledby="streak-heading">
      <p className="eyebrow">Tình hình hiện tại</p>
      <h2 id="streak-heading">Chuỗi trận thua liên tiếp</h2>

      <div className="streak-hero">
        <div className={`streak-counter streak-counter--${statusTone}`}>
          <output
            className="streak-number"
            data-testid="losing-streak"
            aria-label={`Chuỗi trận thua liên tiếp: ${losingStreak}`}
          >
            {losingStreak}
          </output>
          <span className="streak-unit">trận thua liên tiếp</span>
        </div>

        <p className={`streak-status streak-status--${statusTone}`} role="status" data-testid="streak-status">
          {statusMessage}
        </p>
      </div>

      <dl className="streak-stats">
        <div className="stat">
          <dt>Chuỗi bất bại</dt>
          <dd>{unbeatenStreak} trận</dd>
        </div>
        <div className="stat">
          <dt>Tổng trận đã đá</dt>
          <dd>{matches.length}</dd>
        </div>
        <div className="stat">
          <dt>Thắng / Hoà / Thua</dt>
          <dd>
            {totals.W} / {totals.D} / {totals.L}
          </dd>
        </div>
      </dl>

      {latest ? (
        <article className="latest-match" aria-labelledby="latest-match-heading" data-testid="latest-match">
          <header className="latest-match__header">
            <h3 id="latest-match-heading">Trận gần nhất — Vòng {latest.matchday}</h3>
            <span className={`outcome-pill outcome-pill--${latest.outcome}`}>
              {OUTCOME_LABELS[latest.outcome]}
            </span>
          </header>
          <p className="latest-match__line">
            <strong>{latest.venue === "home" ? "Sân nhà" : "Sân khách"}</strong> · {formatDate(latest.date)} ·{" "}
            {latest.competition}
          </p>
          <p className="latest-match__score" data-testid="latest-match-score">
            Man Dan FC <strong>{latest.scoreFor}</strong> – <strong>{latest.scoreAgainst}</strong>{" "}
            {latest.opponent}
          </p>
          <p className="latest-match__note">{latest.note}</p>
        </article>
      ) : (
        <p className="latest-match__note">Chưa có trận đấu nào trong lịch sử.</p>
      )}

      {recent.length > 0 ? (
        <div className="form-strip-wrapper">
          <h3>Phong độ {recent.length} trận gần nhất</h3>
          <ol className="form-strip" aria-label="Kết quả các trận gần nhất, cũ đến mới">
            {recent.map((match) => (
              <li
                key={match.id}
                className={`form-chip form-chip--${match.outcome}`}
                aria-label={`Vòng ${match.matchday} gặp ${match.opponent}: ${OUTCOME_LABELS[match.outcome]}`}
                title={`Vòng ${match.matchday} · ${match.scoreFor}–${match.scoreAgainst} vs ${match.opponent}`}
              >
                {match.outcome}
              </li>
            ))}
          </ol>
        </div>
      ) : null}

      <div className="streak-actions">
        <h3>Mô phỏng kết quả trận tiếp theo</h3>
        <p className="helper-text">
          Thêm kết quả mô phỏng vào lịch sử cục bộ để xem bộ đếm chuỗi thua cập nhật tức thì. Không có dữ liệu nào
          được gửi đi.
        </p>
        <div className="button-row" role="group" aria-label="Chọn kết quả mô phỏng cho trận tiếp theo">
          <button
            type="button"
            className="btn btn--win"
            data-testid="append-win"
            onClick={() => onAppendResult("W")}
          >
            + {OUTCOME_FULL_LABELS.W}
          </button>
          <button
            type="button"
            className="btn btn--draw"
            data-testid="append-draw"
            onClick={() => onAppendResult("D")}
          >
            + {OUTCOME_FULL_LABELS.D}
          </button>
          <button
            type="button"
            className="btn btn--loss"
            data-testid="append-loss"
            onClick={() => onAppendResult("L")}
          >
            + {OUTCOME_FULL_LABELS.L}
          </button>
        </div>
      </div>
    </section>
  );
}
