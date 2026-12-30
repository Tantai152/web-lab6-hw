import { TEAM_ID, TEAM_NAME } from "../data/matchData";
import {
  getRelegationDelta,
  rankStandings,
  type Movement,
  type StandingRow,
} from "../utils/streak";

export interface StandingsTableProps {
  standings: readonly StandingRow[];
  /** Team to highlight as "us"; defaults to Man Dan FC. */
  teamId?: string;
}

const MOVEMENT_LABEL: Record<Movement, string> = {
  up: "Tăng",
  down: "Giảm",
  unchanged: "Giữ nguyên",
};

function MovementCell({ delta, movement }: { delta: number; movement: Movement }) {
  const arrow = movement === "up" ? "▲" : movement === "down" ? "▼" : "●";
  const sign = delta > 0 ? `+${delta}` : `${delta}`;
  const srText =
    movement === "unchanged"
      ? "Không đổi hạng so với vòng trước"
      : `${MOVEMENT_LABEL[movement]} ${Math.abs(delta)} bậc so với vòng trước`;
  return (
    <span className={`delta delta--${movement}`} aria-label={srText}>
      <span aria-hidden="true">
        {arrow} {sign}
      </span>
    </span>
  );
}

export function StandingsTable({ standings, teamId = TEAM_ID }: StandingsTableProps) {
  const ranked = rankStandings(standings);
  const relegation = getRelegationDelta(standings);
  const total = ranked.length;
  const playOffRank = total - 1;

  const teamRow = ranked.find((row) => row.id === teamId);
  const delta = teamRow ? teamRow.delta : relegation?.delta ?? 0;
  const deltaMovement: Movement = delta > 0 ? "up" : delta < 0 ? "down" : "unchanged";

  return (
    <section className="panel standings-panel" aria-labelledby="standings-heading">
      <p className="eyebrow">Bảng xếp hạng sau vòng 16</p>
      <h2 id="standings-heading">Vị trí áp chót &amp; cuộc đua trụ hạng</h2>

      <p className="relegation-summary" data-testid="relegation-delta" data-movement={deltaMovement}>
        <strong>{teamRow?.team ?? TEAM_NAME}</strong> đang đứng{" "}
        <strong>áp chót (hạng {teamRow?.rank ?? playOffRank}/{total})</strong>.{" "}
        {deltaMovement === "unchanged" ? (
          <>Vị trí không thay đổi so với vòng trước.</>
        ) : (
          <>
            So với vòng trước ({teamRow?.previousRank ? `hạng ${teamRow.previousRank}` : "không rõ"}):{" "}
            <strong>
              {delta > 0 ? `tăng ${delta} bậc` : `rơi ${Math.abs(delta)} bậc`}
            </strong>
            .
          </>
        )}{" "}
        Khoảng cách tới nhóm an toàn là{" "}
        <strong>{Math.max(0, (ranked[playOffRank - 2]?.points ?? 0) - (teamRow?.points ?? 0))} điểm</strong>.
      </p>

      <div className="table-scroll" role="region" aria-label="Bảng xếp hạng đầy đủ" tabIndex={0}>
        <table className="standings-table">
          <caption>
            Bảng xếp hạng {total} câu lạc bộ. Hai đội cuối bảng được đánh dấu: áp chót đá play-off trụ hạng, cuối
            bảng xuống hạng trực tiếp.
          </caption>
          <thead>
            <tr>
              <th scope="col">Hạng</th>
              <th scope="col" className="col-team">
                Câu lạc bộ
              </th>
              <th scope="col">Trận</th>
              <th scope="col">T</th>
              <th scope="col">H</th>
              <th scope="col">B</th>
              <th scope="col">BT</th>
              <th scope="col">BB</th>
              <th scope="col">HS</th>
              <th scope="col">Điểm</th>
              <th scope="col">Δ hạng</th>
            </tr>
          </thead>
          <tbody>
            {ranked.map((row) => {
              const isSecondFromBottom = row.rank === playOffRank;
              const isBottom = row.rank === total;
              const isUs = row.id === teamId;
              const classes = [
                "standings-row",
                isSecondFromBottom ? "standings-row--playoff" : "",
                isBottom ? "standings-row--relegated" : "",
                isUs ? "standings-row--us" : "",
              ]
                .filter(Boolean)
                .join(" ");
              return (
                <tr
                  key={row.id}
                  className={classes}
                  data-testid={isUs ? "man-dan-row" : undefined}
                  data-rank={row.rank}
                  data-relegation={isSecondFromBottom ? "true" : undefined}
                >
                  <th scope="row" className="rank-cell">
                    {row.rank}
                    {isSecondFromBottom ? <span className="row-tag row-tag--playoff">Áp chót</span> : null}
                    {isBottom ? <span className="row-tag row-tag--relegated">Xuống hạng</span> : null}
                  </th>
                  <td className="col-team">
                    <span className="team-name">{row.team}</span>
                    {isUs ? <span className="row-tag row-tag--us">CLB của chúng ta</span> : null}
                  </td>
                  <td>{row.played}</td>
                  <td>{row.won}</td>
                  <td>{row.drawn}</td>
                  <td>{row.lost}</td>
                  <td>{row.goalsFor}</td>
                  <td>{row.goalsAgainst}</td>
                  <td>{row.goalDifference > 0 ? `+${row.goalDifference}` : row.goalDifference}</td>
                  <td className="points-cell">{row.points}</td>
                  <td>
                    <MovementCell delta={row.delta} movement={row.movement} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <ul className="legend" aria-label="Chú giải bảng xếp hạng">
        <li>
          <span className="legend-swatch legend-swatch--playoff" aria-hidden="true" /> Áp chót (hạng {playOffRank}) —
          đá play-off trụ hạng
        </li>
        <li>
          <span className="legend-swatch legend-swatch--relegated" aria-hidden="true" /> Cuối bảng (hạng {total}) —
          xuống hạng trực tiếp
        </li>
        <li>
          <span className="legend-swatch legend-swatch--us" aria-hidden="true" /> Man Dan FC
        </li>
      </ul>
    </section>
  );
}
