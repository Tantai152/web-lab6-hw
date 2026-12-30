/**
 * 100% offline mock data for Man Dan FC — no backend, no MongoDB, no network.
 * Everything the Streak Tracker UI renders comes from this module.
 */
import type { MatchOutcome, StandingRow } from "../utils/streak";

export const TEAM_ID = "man-dan-fc";
export const TEAM_NAME = "Man Dan FC";
export const TEAM_NICKNAME = "Những Chiến Binh Bờ Kè";
export const TEAM_STADIUM = "Sân Vận Động Bờ Kè";
export const SEASON_LABEL = "Giải Vô Địch Quốc Gia 2026 — Giai đoạn 1";

export interface MatchRecord {
  id: string;
  matchday: number;
  date: string;
  opponent: string;
  venue: "home" | "away";
  competition: string;
  scoreFor: number;
  scoreAgainst: number;
  outcome: MatchOutcome;
  note: string;
}

/**
 * Chronological order: oldest first, most recent LAST.
 * The trailing run is L, L, L, L → the initial losing streak is 4.
 */
export const MATCH_HISTORY: MatchRecord[] = [
  {
    id: "match-01",
    matchday: 7,
    date: "2026-09-14",
    opponent: "Bình Môn United",
    venue: "home",
    competition: "V-League Mùa Thu",
    scoreFor: 3,
    scoreAgainst: 1,
    outcome: "W",
    note: "Cú đúp của đội trưởng Minh Đan mở màn ngày hội ở Bờ Kè.",
  },
  {
    id: "match-02",
    matchday: 8,
    date: "2026-09-21",
    opponent: "Hà Thành Rangers",
    venue: "away",
    competition: "V-League Mùa Thu",
    scoreFor: 2,
    scoreAgainst: 2,
    outcome: "D",
    note: "Gỡ hoà phút 89 sau quả đá phạt góc lộn xộn.",
  },
  {
    id: "match-03",
    matchday: 9,
    date: "2026-09-28",
    opponent: "Sài Gòn Dockers",
    venue: "home",
    competition: "V-League Mùa Thu",
    scoreFor: 2,
    scoreAgainst: 1,
    outcome: "W",
    note: "Thắng nhọc nhằn nhờ bàn thắng muộn của tiền đạo dự bị.",
  },
  {
    id: "match-04",
    matchday: 10,
    date: "2026-10-05",
    opponent: "Đà Nẵng Wave",
    venue: "away",
    competition: "V-League Mùa Thu",
    scoreFor: 1,
    scoreAgainst: 3,
    outcome: "L",
    note: "Hàng thủ sụp đổ trong 12 phút đầu hiệp hai.",
  },
  {
    id: "match-05",
    matchday: 11,
    date: "2026-10-12",
    opponent: "Cần Thơ Delta",
    venue: "home",
    competition: "V-League Mùa Thu",
    scoreFor: 2,
    scoreAgainst: 0,
    outcome: "W",
    note: "Chiến thắng sạch lưới duy nhất trong 6 vòng gần nhất.",
  },
  {
    id: "match-06",
    matchday: 12,
    date: "2026-10-19",
    opponent: "Hải Phòng Anchors",
    venue: "away",
    competition: "V-League Mùa Thu",
    scoreFor: 1,
    scoreAgainst: 1,
    outcome: "D",
    note: "Trung vệ đội trưởng chơi hay nhất trận, cứu thua trên vạch vôi.",
  },
  {
    id: "match-07",
    matchday: 13,
    date: "2026-10-26",
    opponent: "Vinh City",
    venue: "home",
    competition: "V-League Mùa Thu",
    scoreFor: 1,
    scoreAgainst: 2,
    outcome: "L",
    note: "Dẫn trước rồi tự thua ngược trong 10 phút cuối.",
  },
  {
    id: "match-08",
    matchday: 14,
    date: "2026-11-02",
    opponent: "Huế Imperial",
    venue: "away",
    competition: "V-League Mùa Thu",
    scoreFor: 0,
    scoreAgainst: 3,
    outcome: "L",
    note: "Không có nổi một cú sút trúng đích trong hiệp hai.",
  },
  {
    id: "match-09",
    matchday: 15,
    date: "2026-11-09",
    opponent: "Nha Trang Coral",
    venue: "home",
    competition: "V-League Mùa Thu",
    scoreFor: 0,
    scoreAgainst: 2,
    outcome: "L",
    note: "Khán giả rời sân sớm 15 phút trước khi hết giờ.",
  },
  {
    id: "match-10",
    matchday: 16,
    date: "2026-11-16",
    opponent: "Biên Hòa Timber",
    venue: "away",
    competition: "V-League Mùa Thu",
    scoreFor: 1,
    scoreAgainst: 4,
    outcome: "L",
    note: "Thua đậm đội cuối bảng — chuỗi 4 trận toàn thua kéo dài.",
  },
];

/**
 * Current league table (after matchday 16). Man Dan FC sits 7th of 8 —
 * 2nd-from-bottom — after dropping one place from rank 6.
 */
export const LEAGUE_STANDINGS: StandingRow[] = [
  {
    id: "ha-thanh-rangers",
    team: "Hà Thành Rangers",
    played: 16,
    won: 10,
    drawn: 4,
    lost: 2,
    goalsFor: 30,
    goalsAgainst: 14,
    points: 34,
    previousRank: 2,
  },
  {
    id: "sai-gon-dockers",
    team: "Sài Gòn Dockers",
    played: 16,
    won: 9,
    drawn: 4,
    lost: 3,
    goalsFor: 27,
    goalsAgainst: 15,
    points: 31,
    previousRank: 1,
  },
  {
    id: "vinh-city",
    team: "Vinh City",
    played: 16,
    won: 8,
    drawn: 4,
    lost: 4,
    goalsFor: 24,
    goalsAgainst: 18,
    points: 28,
    previousRank: 4,
  },
  {
    id: "da-nang-wave",
    team: "Đà Nẵng Wave",
    played: 16,
    won: 7,
    drawn: 4,
    lost: 5,
    goalsFor: 23,
    goalsAgainst: 20,
    points: 25,
    previousRank: 5,
  },
  {
    id: "hai-phong-anchors",
    team: "Hải Phòng Anchors",
    played: 16,
    won: 6,
    drawn: 4,
    lost: 6,
    goalsFor: 19,
    goalsAgainst: 21,
    points: 22,
    previousRank: 3,
  },
  {
    id: "nha-trang-coral",
    team: "Nha Trang Coral",
    played: 16,
    won: 5,
    drawn: 3,
    lost: 8,
    goalsFor: 17,
    goalsAgainst: 25,
    points: 18,
    previousRank: 7,
  },
  {
    id: TEAM_ID,
    team: TEAM_NAME,
    played: 16,
    won: 3,
    drawn: 5,
    lost: 8,
    goalsFor: 15,
    goalsAgainst: 29,
    points: 14,
    previousRank: 6,
  },
  {
    id: "bien-hoa-timber",
    team: "Biên Hòa Timber",
    played: 16,
    won: 2,
    drawn: 3,
    lost: 11,
    goalsFor: 11,
    goalsAgainst: 34,
    points: 9,
    previousRank: 8,
  },
];

export type FanSentiment = "furious" | "frustrated" | "grim" | "hopeful";

export interface FanReaction {
  id: string;
  author: string;
  handle: string;
  stand: string;
  timestamp: string;
  source: "Facebook" | "Diễn đàn Bờ Kè" | "TikTok" | "Group Zalo";
  sentiment: FanSentiment;
  headline: string;
  body: string;
  likes: number;
  tags: string[];
}

/** Post-match fan reaction stories after the 1–4 defeat to Biên Hòa Timber. */
export const FAN_REACTIONS: FanReaction[] = [
  {
    id: "story-01",
    author: "Hội Cổ Động Bờ Kè",
    handle: "@bokefanclub",
    stand: "Khán đài B",
    timestamp: "2026-11-16T21:42:00+07:00",
    source: "Facebook",
    sentiment: "furious",
    headline: "“4 trận toàn thua — ban huấn luyện cần trả lời ngay!”",
    body: "Chúng tôi thức cả đêm chờ xe đội bóng về. Phòng thay đồ im lặng, không ai ra gặp CĐV. Mùa này mà xuống hạng thì lỗi thuộc về những người ngồi ghế nóng.",
    likes: 1284,
    tags: ["#ManDanFC", "#SaThai"],
  },
  {
    id: "story-02",
    author: "Nguyễn Mai Anh",
    handle: "@maianh.boke",
    stand: "Khán đài A",
    timestamp: "2026-11-16T22:05:00+07:00",
    source: "Diễn đàn Bờ Kè",
    sentiment: "frustrated",
    headline: "Hàng thủ thủng lưới 11 bàn trong 4 vòng, sao vẫn đá đúng sơ đồ cũ?",
    body: "Đội bạn chỉ cần hai đường chuyền là xuyên thẳng hàng thủ. Thay người thì chậm, đá phạt góc thì không có phương án. Xem mà tức anh ách.",
    likes: 642,
    tags: ["#HangThu", "#ChienThuat"],
  },
  {
    id: "story-03",
    author: "Trần Quốc Huy",
    handle: "@huy_boke_ultras",
    stand: "Khu vực cầu môn",
    timestamp: "2026-11-16T22:18:00+07:00",
    source: "TikTok",
    sentiment: "grim",
    headline: "Biên Hòa Timber thắng 4–1 ngay trên sân khách, còn gì để nói?",
    body: "Clip bàn thua thứ ba đang lan khắp TikTok. Hậu vệ cánh đứng nhìn tiền đạo đối phương sút vào góc xa. Đá như vậy thì áp chót là xứng đáng.",
    likes: 930,
    tags: ["#BienHoaTimber", "#Crisis"],
  },
  {
    id: "story-04",
    author: "Lê Thu Hà",
    handle: "@thuha.standA",
    stand: "Khán đài A",
    timestamp: "2026-11-16T22:40:00+07:00",
    source: "Facebook",
    sentiment: "hopeful",
    headline: "Vẫn còn 6 vòng nữa, cần một trận thắng để cắt chuỗi!",
    body: "Tôi vẫn tin vào lứa trẻ học viện. Chỉ cần thắng trận sân nhà tuần sau là tinh thần trở lại ngay. CĐV đừng quay lưng, hãy đến sân tiếp lửa.",
    likes: 417,
    tags: ["#TinYeu", "#ManDanFC"],
  },
  {
    id: "story-05",
    author: "Phạm Đức Long",
    handle: "@long_analyst",
    stand: "Diễn đàn trực tuyến",
    timestamp: "2026-11-17T07:15:00+07:00",
    source: "Group Zalo",
    sentiment: "frustrated",
    headline: "Phân tích nhanh: Man Dan FC thua 11 bàn sau 6 vòng, chuyển hoá cơ hội chỉ 8%",
    body: "Chỉ số kỳ vọng bàn thắng (xG) của đội vẫn ở mức trung bình nhưng khả năng dứt điểm quá kém. Hàng tiền vệ mất bóng 19 lần mỗi trận. Cần thay đổi nhân sự ở tuyến giữa trước khi quá muộn.",
    likes: 288,
    tags: ["#PhanTich", "#xG"],
  },
];

/** Sentiment → human-readable Vietnamese label for accessible badges. */
export const SENTIMENT_LABELS: Record<FanSentiment, string> = {
  furious: "Phẫn nộ",
  frustrated: "Thất vọng",
  grim: "Bi quan",
  hopeful: "Hy vọng",
};
