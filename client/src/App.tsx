import { useCallback, useMemo, useState } from "react";
import { FanReactionStories } from "./components/FanReactionStories";
import { RumTelemetryPanel } from "./components/RumTelemetryPanel";
import { StandingsTable } from "./components/StandingsTable";
import { StreakBanner } from "./components/StreakBanner";
import {
  LEAGUE_STANDINGS,
  MATCH_HISTORY,
  SEASON_LABEL,
  TEAM_NAME,
  TEAM_NICKNAME,
  TEAM_STADIUM,
  type MatchRecord,
} from "./data/matchData";
import type { MatchOutcome } from "./utils/streak";

let simulationSequence = 0;

const SIMULATED_FIXTURES: Record<MatchOutcome, { opponent: string; scoreFor: number; scoreAgainst: number; note: string }> = {
  W: {
    opponent: "Bình Môn United",
    scoreFor: 2,
    scoreAgainst: 0,
    note: "Trận mô phỏng: Man Dan FC thắng sạch lưới, chấm dứt chuỗi trận thua.",
  },
  D: {
    opponent: "Hà Thành Rangers",
    scoreFor: 1,
    scoreAgainst: 1,
    note: "Trận mô phỏng: chia điểm nghẹt thở ở những phút cuối.",
  },
  L: {
    opponent: "Biên Hòa Timber",
    scoreFor: 0,
    scoreAgainst: 2,
    note: "Trận mô phỏng: chuỗi trận thua tiếp tục kéo dài thêm một vòng.",
  },
};

function createSimulatedMatch(previous: readonly MatchRecord[], outcome: MatchOutcome): MatchRecord {
  simulationSequence += 1;
  const last = previous[previous.length - 1];
  const matchday = (last?.matchday ?? 0) + 1;
  const baseDate = last ? new Date(last.date) : new Date("2026-11-16T00:00:00Z");
  const nextDate = new Date(baseDate.getTime() + 7 * 24 * 60 * 60 * 1000);
  const fixture = SIMULATED_FIXTURES[outcome];
  const venue: MatchRecord["venue"] = matchday % 2 === 0 ? "away" : "home";

  return {
    id: `sim-${matchday}-${simulationSequence}`,
    matchday,
    date: nextDate.toISOString().slice(0, 10),
    opponent: fixture.opponent,
    venue,
    competition: "Mô phỏng trực tuyến (offline)",
    scoreFor: fixture.scoreFor,
    scoreAgainst: fixture.scoreAgainst,
    outcome,
    note: fixture.note,
  };
}

export default function App() {
  const [matches, setMatches] = useState<MatchRecord[]>(() => [...MATCH_HISTORY]);

  const handleAppendResult = useCallback((outcome: MatchOutcome) => {
    setMatches((previous) => [...previous, createSimulatedMatch(previous, outcome)]);
  }, []);

  const isSimulated = useMemo(() => matches.length > MATCH_HISTORY.length, [matches.length]);

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Bỏ qua điều hướng, đến nội dung chính
      </a>

      <header className="site-header">
        <div className="site-header__inner">
          <div className="brand">
            <span className="brand__crest" aria-hidden="true">
              MĐ
            </span>
            <div>
              <p className="brand__eyebrow">{TEAM_NAME} · {TEAM_NICKNAME}</p>
              <h1 className="brand__title">Man Dan FC — Streak Tracker &amp; Crisis Desk</h1>
            </div>
          </div>
          <ul className="header-meta" aria-label="Thông tin giải đấu">
            <li>
              <span className="header-meta__label">Mùa giải</span>
              <span className="header-meta__value">{SEASON_LABEL}</span>
            </li>
            <li>
              <span className="header-meta__label">Sân nhà</span>
              <span className="header-meta__value">{TEAM_STADIUM}</span>
            </li>
            <li>
              <span className="header-meta__label">Chế độ dữ liệu</span>
              <span className="header-meta__value">
                100% ngoại tuyến / mô phỏng{isSimulated ? " · đã thêm trận mô phỏng" : ""}
              </span>
            </li>
          </ul>
        </div>
      </header>

      <main id="main-content" className="site-main" tabIndex={-1}>
        <div className="layout-grid">
          <div className="layout-grid__primary">
            <StreakBanner matches={matches} onAppendResult={handleAppendResult} />
            <StandingsTable standings={LEAGUE_STANDINGS} />
          </div>
          <div className="layout-grid__secondary">
            <RumTelemetryPanel />
            <FanReactionStories />
          </div>
        </div>
      </main>

      <footer className="site-footer">
        <p>
          Lab 6 — Homework 3 · {TEAM_NAME} Streak Tracker · Dữ liệu mô phỏng ngoại tuyến, không kết nối backend hay
          MongoDB. RUM cục bộ theo dõi LCP / INP / CLS ngay cả khi chưa cấu hình Sentry DSN.
        </p>
      </footer>
    </div>
  );
}
