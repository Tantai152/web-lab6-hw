import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import App from "./App";
import { FAN_REACTIONS, LEAGUE_STANDINGS, MATCH_HISTORY, TEAM_ID, TEAM_NAME } from "./data/matchData";
import { calculateLosingStreak } from "./utils/streak";

function renderApp() {
  return render(<App />);
}

describe("App — Man Dan FC Streak Tracker", () => {
  it("renders the main heading and semantic landmarks", () => {
    renderApp();
    expect(screen.getByRole("heading", { level: 1, name: /Man Dan FC — Streak Tracker/i })).toBeInTheDocument();
    expect(screen.getAllByRole("banner").length).toBeGreaterThan(0);
    expect(screen.getByRole("main")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: /Chuỗi trận thua liên tiếp/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: /Vị trí áp chót/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: /Phản ứng của người hâm mộ/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: /RUM Telemetry/i })).toBeInTheDocument();
  });

  it("shows the initial 4-match losing streak derived from the mock history", () => {
    renderApp();
    const expected = calculateLosingStreak(MATCH_HISTORY);
    expect(expected).toBe(4);
    expect(screen.getByTestId("losing-streak")).toHaveTextContent(String(expected));
    expect(screen.getByTestId("streak-status")).toHaveTextContent(/Báo động đỏ/i);
    expect(screen.getByTestId("latest-match")).toHaveTextContent("Biên Hòa Timber");
  });

  it("cuts the streak to 0 when a simulated win is appended, and extends it again on a loss", () => {
    renderApp();
    const counter = screen.getByTestId("losing-streak");

    fireEvent.click(screen.getByTestId("append-win"));
    expect(counter).toHaveTextContent("0");
    expect(screen.getByTestId("streak-status")).toHaveTextContent(/đã bị cắt/i);
    expect(screen.getByTestId("latest-match-score")).toHaveTextContent(/2\s*–\s*0/);

    fireEvent.click(screen.getByTestId("append-loss"));
    expect(counter).toHaveTextContent("1");

    fireEvent.click(screen.getByTestId("append-loss"));
    expect(counter).toHaveTextContent("2");

    // Draw also stops a losing streak.
    fireEvent.click(screen.getByTestId("append-draw"));
    expect(counter).toHaveTextContent("0");
    expect(screen.getByTestId("latest-match")).toHaveTextContent("Hà Thành Rangers");
  });

  it("highlights Man Dan FC as 2nd-from-bottom with a -1 rank delta", () => {
    renderApp();
    const row = screen.getByTestId("man-dan-row");
    expect(row).toHaveAttribute("data-rank", "7");
    expect(row).toHaveAttribute("data-relegation", "true");
    expect(row).toHaveClass("standings-row--us", "standings-row--playoff");
    expect(within(row).getByText(TEAM_NAME)).toBeInTheDocument();
    expect(within(row).getByText("Áp chót")).toBeInTheDocument();
    expect(within(row).getByText("▼ -1")).toBeInTheDocument();

    const summary = screen.getByTestId("relegation-delta");
    expect(summary).toHaveTextContent(/áp chót \(hạng 7\/8\)/i);
    expect(summary).toHaveTextContent(/rơi 1 bậc/i);
    expect(summary).toHaveAttribute("data-movement", "down");

    // Exactly one team is the 2nd-from-bottom side, and it is Man Dan FC.
    expect(secondFromBottomInMockTable()).toBe(TEAM_ID);
  });

  it("renders every fan reaction story with one list item per story", () => {
    renderApp();
    const stories = screen.getAllByTestId("fan-story");
    expect(stories).toHaveLength(FAN_REACTIONS.length);
    expect(stories.map((story) => story.querySelector("h3")?.textContent)).toEqual(
      FAN_REACTIONS.map((story) => story.headline),
    );
  });

  it("shows the offline Sentry RUM state and Core Web Vitals badges", () => {
    renderApp();
    // No VITE_SENTRY_DSN in the test env → Sentry must stay disabled & safe.
    const sentry = screen.getByTestId("sentry-status");
    expect(sentry).toHaveAttribute("data-enabled", "false");
    expect(sentry).toHaveTextContent(/chế độ offline an toàn/i);
    expect(screen.getByTestId("vital-lcp")).toBeInTheDocument();
    expect(screen.getByTestId("vital-inp")).toBeInTheDocument();
    expect(screen.getByTestId("vital-cls")).toBeInTheDocument();
  });

  it("degrades LCP/INP/CLS into the poor range when simulating a matchday spike, then resets", () => {
    renderApp();
    const lcp = screen.getByTestId("vital-lcp");
    const inp = screen.getByTestId("vital-inp");
    const cls = screen.getByTestId("vital-cls");

    const initialLcp = lcp.textContent;
    fireEvent.click(screen.getByTestId("simulate-spike"));

    expect(lcp).toHaveTextContent("4.26 s");
    expect(lcp).toHaveAttribute("data-rating", "poor");
    expect(inp).toHaveTextContent("568 ms");
    expect(inp).toHaveAttribute("data-rating", "poor");
    expect(cls).toHaveTextContent("0.27");
    expect(cls).toHaveAttribute("data-rating", "poor");
    expect(screen.getByTestId("vitals-source")).toHaveTextContent(/Matchday Spike/i);
    expect(screen.getByTestId("spike-status")).toHaveTextContent(/12\.000 CĐV/);

    fireEvent.click(screen.getByTestId("reset-vitals"));
    expect(lcp).toHaveTextContent(initialLcp ?? "");
    expect(screen.getByTestId("spike-status")).toHaveTextContent(/Đã đặt lại/i);
  });
});

function secondFromBottomInMockTable(): string | undefined {
  // Re-derive from the shared mock table so the UI assertion and pure logic
  // cannot drift apart.
  const ranked = [...LEAGUE_STANDINGS].sort((a, b) => b.points - a.points);
  return ranked[ranked.length - 2]?.id;
}
