import {
  postSchema,
  storiesSchema,
  type Post,
  type Story,
} from '../schemas/post.schema';

/**
 * Fallback feed for local/offline development.
 * All media are self-contained SVG data URIs so images render even with no network.
 * The incident coverage below is illustrative demo content for the campaign
 * #JusticeForHimassTanVuu â€” it does not assert unverified facts about any person.
 */

export const DEMO_VIEWER_UID = 'demo-viewer-uid';
export const DEMO_VIEWER_NAME = 'Báº¡n (khÃ¡ch demo)';

type Motif = 'vigil' | 'petition' | 'factcheck' | 'legal' | 'mural' | 'press';

interface SceneSpec {
  motif: Motif;
  colors: [string, string, string];
  kicker: string;
}

const FONT = "Inter, 'Segoe UI', system-ui, -apple-system, sans-serif";

function motifArt(motif: Motif, accent: string): string {
  switch (motif) {
    case 'vigil':
      return `
        <g transform="translate(0 0)">
          ${[180, 360, 540, 720, 900, 1020]
            .map((x, i) => {
              const h = [150, 190, 130, 210, 160, 120][i] ?? 150;
              const y = 640 - h;
              return `
              <ellipse cx="${x}" cy="${y + 8}" rx="78" ry="78" fill="${accent}" opacity="0.16"/>
              <rect x="${x - 26}" y="${y}" width="52" height="${h}" rx="12" fill="#f7ecd8"/>
              <rect x="${x - 26}" y="${y}" width="18" height="${h}" rx="12" fill="#ffffff" opacity="0.45"/>
              <path d="M ${x} ${y - 46} C ${x + 22} ${y - 22}, ${x + 16} ${y - 4}, ${x} ${y - 4} C ${x - 16} ${y - 4}, ${x - 22} ${y - 22}, ${x} ${y - 46} Z" fill="${accent}"/>
              <path d="M ${x} ${y - 28} C ${x + 9} ${y - 16}, ${x + 7} ${y - 8}, ${x} ${y - 8} C ${x - 7} ${y - 8}, ${x - 9} ${y - 16}, ${x} ${y - 28} Z" fill="#fff6c9"/>`;
            })
            .join('')}
        </g>`;
    case 'petition':
      return `
        <g transform="translate(360 130)">
          <rect x="18" y="22" width="460" height="520" rx="20" fill="#000" opacity="0.25"/>
          <rect x="0" y="0" width="460" height="520" rx="20" fill="#fbf7ef"/>
          <rect x="40" y="48" width="240" height="26" rx="13" fill="${accent}"/>
          ${Array.from({ length: 8 })
            .map((_, i) => `<rect x="40" y="${108 + i * 34}" width="${i % 3 === 2 ? 250 : 380}" height="12" rx="6" fill="#c9c2b4"/>`)
            .join('')}
          <path d="M 60 452 C 110 410, 140 480, 190 438 S 280 420, 340 450" stroke="#1d2a4a" stroke-width="7" fill="none" stroke-linecap="round"/>
          <circle cx="366" cy="430" r="54" fill="none" stroke="${accent}" stroke-width="8" opacity="0.85"/>
          <circle cx="366" cy="430" r="36" fill="${accent}" opacity="0.22"/>
          <path d="M 344 430 l 16 16 l 30 -34" stroke="${accent}" stroke-width="9" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
        </g>`;
    case 'factcheck':
      return `
        <g transform="translate(150 150)">
          <rect x="0" y="0" width="430" height="470" rx="26" fill="#ffffff" opacity="0.94"/>
          ${[0, 1, 2, 3, 4]
            .map(
              (i) => `
              <rect x="44" y="${54 + i * 78}" width="40" height="40" rx="10" fill="${i < 3 ? accent : '#cbd5e1'}"/>
              <path d="M 54 ${74 + i * 78} l 9 10 l 15 -19" stroke="#0b1020" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round" opacity="${i < 3 ? 1 : 0}"/>
              <rect x="110" y="${60 + i * 78}" width="${i % 2 === 0 ? 250 : 190}" height="14" rx="7" fill="#94a3b8"/>
              <rect x="110" y="${84 + i * 78}" width="${i % 2 === 0 ? 170 : 230}" height="10" rx="5" fill="#cbd5e1"/>`,
            )
            .join('')}
        </g>
        <g transform="translate(720 360)">
          <circle cx="0" cy="0" r="150" fill="#ffffff" opacity="0.16"/>
          <circle cx="0" cy="0" r="128" fill="none" stroke="#ffffff" stroke-width="20" opacity="0.92"/>
          <rect x="-22" y="116" width="44" height="150" rx="22" transform="rotate(-45 0 116)" fill="#ffffff" opacity="0.92"/>
          <path d="M -48 0 l 34 34 l 66 -72" stroke="${accent}" stroke-width="20" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
        </g>`;
    case 'legal':
      return `
        <g transform="translate(600 120)" fill="none" stroke="#ffffff" stroke-linecap="round" stroke-linejoin="round">
          <rect x="-14" y="80" width="28" height="470" rx="10" fill="#ffffff" stroke="none" opacity="0.94"/>
          <rect x="-170" y="536" width="340" height="30" rx="14" fill="#ffffff" stroke="none" opacity="0.94"/>
          <rect x="-230" y="92" width="460" height="22" rx="11" fill="#ffffff" stroke="none" opacity="0.94"/>
          <circle cx="0" cy="70" r="26" fill="${accent}" stroke="none"/>
          <path d="M -230 104 L -320 300 L -140 300 Z" stroke-width="12"/>
          <path d="M -330 300 Q -230 360 -130 300" stroke="${accent}" stroke-width="16"/>
          <path d="M 230 104 L 140 300 L 320 300 Z" stroke-width="12"/>
          <path d="M 130 300 Q 230 360 330 300" stroke="${accent}" stroke-width="16"/>
        </g>`;
    case 'mural':
      return `
        <g transform="translate(130 150)">
          ${[
            ['#f4b6c2', 0, 0, 220, 300, -4],
            ['#ffe08a', 226, 20, 210, 260, 3],
            ['#9ad4ff', 444, 0, 230, 330, -2],
            ['#b8f2c9', 682, 24, 220, 280, 4],
          ]
            .map(
              ([color, x, y, w, h, rot]) => `
              <g transform="translate(${x} ${y}) rotate(${rot})">
                <rect x="6" y="8" width="${w}" height="${h}" rx="14" fill="#000" opacity="0.22"/>
                <rect width="${w}" height="${h}" rx="14" fill="${color}"/>
                <rect x="24" y="26" width="${Number(w) - 48}" height="18" rx="9" fill="#0b1020" opacity="0.55"/>
                <rect x="24" y="58" width="${Number(w) - 90}" height="12" rx="6" fill="#0b1020" opacity="0.32"/>
                <path d="M ${Number(w) / 2} ${Number(h) - 64} c -34 -30 -58 -50 -58 -78 a 30 30 0 0 1 58 -12 a 30 30 0 0 1 58 12 c 0 28 -24 48 -58 78 z" fill="${accent}" opacity="0.9"/>
              </g>`,
            )
            .join('')}
        </g>`;
    case 'press':
      return `
        <g transform="translate(600 420)">
          <circle r="250" fill="${accent}" opacity="0.12"/>
          <circle r="180" fill="${accent}" opacity="0.14"/>
          <rect x="-46" y="-230" width="92" height="200" rx="46" fill="#e2e8f0"/>
          ${Array.from({ length: 7 })
            .map((_, i) => `<rect x="-46" y="${-212 + i * 24}" width="92" height="8" fill="#94a3b8" opacity="0.7"/>`)
            .join('')}
          <rect x="-20" y="-40" width="40" height="170" rx="16" fill="#f8fafc"/>
          <rect x="-120" y="120" width="240" height="44" rx="22" fill="#0b1020" opacity="0.8"/>
          <path d="M -150 -150 Q -210 -40 -150 70" stroke="#ffffff" stroke-width="12" fill="none" stroke-linecap="round" opacity="0.7"/>
          <path d="M -206 -176 Q -290 -40 -206 96" stroke="#ffffff" stroke-width="10" fill="none" stroke-linecap="round" opacity="0.4"/>
          <path d="M 150 -150 Q 210 -40 150 70" stroke="#ffffff" stroke-width="12" fill="none" stroke-linecap="round" opacity="0.7"/>
          <path d="M 206 -176 Q 290 -40 206 96" stroke="#ffffff" stroke-width="10" fill="none" stroke-linecap="round" opacity="0.4"/>
        </g>`;
  }
}

function makeSceneDataUri({ motif, colors, kicker }: SceneSpec): string {
  const [from, to, accent] = colors;
  const skyline = Array.from({ length: 14 })
    .map((_, i) => {
      const w = 70 + ((i * 37) % 50);
      const h = 70 + ((i * 53) % 130);
      return `<rect x="${i * 90 - 20}" y="${740 - h}" width="${w}" height="${h}" rx="8" fill="#05060d" opacity="0.5"/>`;
    })
    .join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 800" width="1200" height="800">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="${from}"/>
        <stop offset="0.55" stop-color="${to}"/>
        <stop offset="1" stop-color="${from}"/>
      </linearGradient>
      <radialGradient id="glow" cx="0.5" cy="0.42" r="0.6">
        <stop offset="0" stop-color="${accent}" stop-opacity="0.5"/>
        <stop offset="1" stop-color="${accent}" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="1200" height="800" fill="url(#bg)"/>
    <rect width="1200" height="800" fill="url(#glow)"/>
    <circle cx="120" cy="110" r="3" fill="#fff" opacity="0.6"/>
    <circle cx="280" cy="70" r="2" fill="#fff" opacity="0.5"/>
    <circle cx="980" cy="120" r="3" fill="#fff" opacity="0.55"/>
    <circle cx="1080" cy="60" r="2" fill="#fff" opacity="0.4"/>
    <circle cx="860" cy="50" r="2" fill="#fff" opacity="0.4"/>
    ${skyline}
    ${motifArt(motif, accent)}
    <rect x="0" y="640" width="1200" height="160" fill="#05060d" opacity="0.42"/>
    <text x="56" y="708" fill="#ffffff" font-family="${FONT}" font-size="30" font-weight="700" letter-spacing="0.5">${kicker}</text>
    <text x="56" y="748" fill="${accent}" font-family="${FONT}" font-size="24" font-weight="700" letter-spacing="1.2">#JusticeForHimassTanVuu</text>
  </svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function hoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
}

function minutesAgo(minutes: number): string {
  return new Date(Date.now() - minutes * 60 * 1000).toISOString();
}

const storyDefs: Array<Omit<Story, '_id' | 'coverUrl' | 'summary'> & { motif: Motif; colors: [string, string, string]; summary: string }> = [
  {
    title: 'Lá»… tháº¯p náº¿n cáº§u cÃ´ng lÃ½',
    location: 'Há»“ HoÃ n Kiáº¿m, HÃ  Ná»™i',
    dateLabel: 'Tá»‘i nay Â· 21:00',
    accent: '#ffb454',
    motif: 'vigil',
    colors: ['#140c2e', '#4b1d52', '#ffb454'],
    summary:
      'Cá»™ng Ä‘á»“ng mang náº¿n vÃ  hoa Ä‘áº¿n khu vá»±c há»“ Ä‘á»ƒ tÆ°á»Ÿng nhá»›, cáº§u mong má»™t quÃ¡ trÃ¬nh Ä‘iá»u tra minh báº¡ch vÃ  cÃ´ng báº±ng.',
  },
  {
    title: 'Trao 12.000 chá»¯ kÃ½ kiáº¿n nghá»‹',
    location: 'TP. Há»“ ChÃ­ Minh',
    dateLabel: 'HÃ´m nay Â· 09:30',
    accent: '#ff8a5c',
    motif: 'petition',
    colors: ['#101a3a', '#2b3e78', '#ff8a5c'],
    summary:
      'Äáº¡i diá»‡n nhÃ³m Chiáº¿n dá»‹ch trao báº£n kiáº¿n nghá»‹ táº­p thá»ƒ yÃªu cáº§u cÆ¡ quan chá»©c nÄƒng sá»›m cÃ´ng bá»‘ káº¿t luáº­n Ä‘iá»u tra.',
  },
  {
    title: 'BÃ n trÃ²n kiá»ƒm chá»©ng thÃ´ng tin',
    location: 'ÄÃ  Náºµng',
    dateLabel: 'HÃ´m qua Â· 19:00',
    accent: '#5ad1ff',
    motif: 'factcheck',
    colors: ['#0b2233', '#155e75', '#5ad1ff'],
    summary:
      'NhÃ³m kiá»ƒm chá»©ng Ä‘á»™c láº­p rÃ  soÃ¡t cÃ¡c Ä‘oáº¡n clip lan truyá»n, tÃ¡ch rÃµ dá»¯ kiá»‡n Ä‘Ã£ xÃ¡c minh vÃ  thÃ´ng tin chÆ°a kiá»ƒm chá»©ng.',
  },
  {
    title: 'TÆ° váº¥n phÃ¡p lÃ½ miá»…n phÃ­',
    location: 'Cáº§n ThÆ¡',
    dateLabel: 'HÃ´m qua Â· 14:00',
    accent: '#ffd166',
    motif: 'legal',
    colors: ['#1c1630', '#3b2f63', '#ffd166'],
    summary:
      'CÃ¡c luáº­t sÆ° tÃ¬nh nguyá»‡n hÆ°á»›ng dáº«n ngÆ°á»i dÃ¢n vá» quyá»n tiáº¿p cáº­n thÃ´ng tin vÃ  cÃ¡ch gá»­i yÃªu cáº§u, pháº£n Ã¡nh Ä‘Ãºng tháº©m quyá»n.',
  },
  {
    title: 'GÃ³c kÃ½ á»©c & lá»i há»©a',
    location: 'Huáº¿',
    dateLabel: '2 ngÃ y trÆ°á»›c',
    accent: '#ff7aa2',
    motif: 'mural',
    colors: ['#10233a', '#1f4d6b', '#ff7aa2'],
    summary:
      'Bá»©c tÆ°á»ng poster do sinh viÃªn thá»±c hiá»‡n ghi láº¡i cÃ¡c má»‘c thá»i gian cá»§a chiáº¿n dá»‹ch vÃ  nhá»¯ng lá»i há»©a theo Ä‘uá»•i sá»± tháº­t.',
  },
  {
    title: 'Há»p bÃ¡o cáº­p nháº­t há»“ sÆ¡',
    location: 'HÃ  Ná»™i',
    dateLabel: '2 ngÃ y trÆ°á»›c',
    accent: '#c4b5fd',
    motif: 'press',
    colors: ['#191331', '#4c1d95', '#c4b5fd'],
    summary:
      'Äáº¡i diá»‡n chiáº¿n dá»‹ch thÃ´ng tin vá» tiáº¿n Ä‘á»™ thu tháº­p chá»©ng cá»© vÃ  kÃªu gá»i cá»™ng Ä‘á»“ng bÃ¬nh tÄ©nh, khÃ´ng lan truyá»n thÃ´ng tin chÆ°a kiá»ƒm chá»©ng.',
  },
];

export const MOCK_STORIES: Story[] = storiesSchema.parse(
  storyDefs.map((def, index) => ({
    _id: `story-${def.motif}-${index + 1}`,
    title: def.title,
    location: def.location,
    dateLabel: def.dateLabel,
    accent: def.accent,
    summary: def.summary,
    coverUrl: makeSceneDataUri({ motif: def.motif, colors: def.colors, kicker: def.title.toUpperCase() }),
  })),
);

const postDefs: Array<{
  _id: string;
  authorUid: string;
  authorName: string;
  motif: Motif;
  colors: [string, string, string];
  kicker: string;
  caption: string;
  likes: string[];
  createdAt: string;
}> = [
  {
    _id: 'post-001-campaign-update',
    authorUid: 'uid-campaign-board',
    authorName: 'Ban Äiá»u hÃ nh Chiáº¿n dá»‹ch',
    motif: 'press',
    colors: ['#1f1147', '#5b21b6', '#f0abfc'],
    kicker: 'Cáº¬P NHáº¬T 20:00',
    caption:
      'Cáº­p nháº­t 20:00 Â· Há»“ sÆ¡ kiáº¿n nghá»‹ Ä‘Ã£ Ä‘Æ°á»£c tiáº¿p nháº­n. Chiáº¿n dá»‹ch tiáº¿p tá»¥c kÃªu gá»i minh báº¡ch thÃ´ng tin vÃ  Ä‘á» nghá»‹ cá»™ng Ä‘á»“ng chá»‰ chia sáº» nguá»“n Ä‘Ã£ kiá»ƒm chá»©ng. #JusticeForHimassTanVuu',
    likes: ['uid-minh-anh', 'uid-luat-su-trang', 'uid-ban-kiem-chung'],
    createdAt: minutesAgo(52),
  },
  {
    _id: 'post-002-candle-vigil',
    authorUid: 'uid-minh-anh',
    authorName: 'Minh Anh Â· TÃ¬nh nguyá»‡n viÃªn',
    motif: 'vigil',
    colors: ['#0f0a24', '#3b1a4f', '#ffb454'],
    kicker: 'ÄÃŠM 22:10 Â· Há»’ HOÃ€N KIáº¾M',
    caption:
      'Nhá»¯ng ngá»n náº¿n Ä‘Ã£ Ä‘Æ°á»£c tháº¯p lÃªn. Mong ráº±ng sá»± kiÃªn trÃ¬ vÃ  bÃ¬nh tÄ©nh cá»§a cá»™ng Ä‘á»“ng sáº½ Ä‘Æ°á»£c Ä‘á»n Ä‘Ã¡p báº±ng má»™t káº¿t luáº­n cÃ´ng báº±ng, rÃµ rÃ ng. #JusticeForHimassTanVuu',
    likes: ['uid-campaign-board', 'uid-hieu-student', 'uid-pv-hien', 'uid-dan-community'],
    createdAt: hoursAgo(3),
  },
  {
    _id: 'post-003-legal-rights',
    authorUid: 'uid-luat-su-trang',
    authorName: 'LS. Thu Trang Â· TÆ° váº¥n phÃ¡p lÃ½',
    motif: 'legal',
    colors: ['#17122b', '#3d2c6b', '#ffd166'],
    kicker: 'QUYá»€N TIáº¾P Cáº¬N THÃ”NG TIN',
    caption:
      'Nháº¯c láº¡i cho má»i ngÆ°á»i: yÃªu cáº§u cung cáº¥p thÃ´ng tin pháº£i gá»­i Ä‘Ãºng cÆ¡ quan cÃ³ tháº©m quyá»n, nÃªu rÃµ ná»™i dung vÃ  giá»¯ láº¡i biÃªn nháº­n. Äá»«ng chia sáº» thÃ´ng tin cÃ¡ nhÃ¢n cá»§a ngÆ°á»i khÃ¡c khi chÆ°a Ä‘Æ°á»£c phÃ©p.',
    likes: ['uid-minh-anh', 'uid-hieu-student'],
    createdAt: hoursAgo(6),
  },
  {
    _id: 'post-004-factcheck-thread',
    authorUid: 'uid-ban-kiem-chung',
    authorName: 'Ban Kiá»ƒm chá»©ng Cá»™ng Ä‘á»“ng',
    motif: 'factcheck',
    colors: ['#071c2b', '#0e4f63', '#5ad1ff'],
    kicker: 'KIá»‚M CHá»¨NG #03',
    caption:
      'PhÃ¢n loáº¡i clip Ä‘ang lan truyá»n: 2 clip cÃ³ nguá»“n gá»‘c rÃµ rÃ ng, 1 clip bá»‹ cáº¯t ghÃ©p vÃ  1 clip chÆ°a xÃ¡c minh Ä‘Æ°á»£c thá»i gian. Äá» nghá»‹ má»i ngÆ°á»i dá»«ng chia sáº» clip chÆ°a kiá»ƒm chá»©ng.',
    likes: ['uid-campaign-board', 'uid-luat-su-trang', 'uid-pv-hien', 'uid-minh-anh', 'uid-hieu-student'],
    createdAt: hoursAgo(11),
  },
  {
    _id: 'post-005-mural-wall',
    authorUid: 'uid-hieu-student',
    authorName: 'Hiáº¿u Â· NhÃ³m Má»¹ thuáº­t Cá»™ng Ä‘á»“ng',
    motif: 'mural',
    colors: ['#0c2036', '#1b4b68', '#ff7aa2'],
    kicker: 'TÆ¯á»œNG POSTER Â· HUáº¾',
    caption:
      'Tá»¥i mÃ¬nh váº½ xong bá»©c tÆ°á»ng poster ghi láº¡i cÃ¡c má»‘c thá»i gian cá»§a chiáº¿n dá»‹ch. Ai Ä‘i ngang qua Huáº¿ ghÃ© xem vÃ  Ä‘á»ƒ láº¡i má»™t lá»i nháº¯n nhÃ©. #JusticeForHimassTanVuu',
    likes: ['uid-dan-community'],
    createdAt: hoursAgo(20),
  },
  {
    _id: 'post-006-press-briefing',
    authorUid: 'uid-pv-hien',
    authorName: 'PV. Hiá»n Â· GÃ³c nhÃ¬n CÃ´ng dÃ¢n',
    motif: 'petition',
    colors: ['#241326', '#6b2145', '#ff8a5c'],
    kicker: 'Há»ŒP BÃO Â· 15:00',
    caption:
      'TÆ°á»ng thuáº­t há»p bÃ¡o: Ä‘áº¡i diá»‡n chiáº¿n dá»‹ch cho biáº¿t sáº½ tiáº¿p tá»¥c Ä‘á»‘i thoáº¡i trong khuÃ´n khá»• phÃ¡p luáº­t vÃ  kÃªu gá»i cá»™ng Ä‘á»“ng khÃ´ng lan truyá»n thÃ´ng tin chÆ°a kiá»ƒm chá»©ng.',
    likes: ['uid-ban-kiem-chung', 'uid-campaign-board'],
    createdAt: hoursAgo(30),
  },
];

export const MOCK_POSTS: Post[] = postDefs.map((def) =>
  postSchema.parse({
    _id: def._id,
    authorUid: def.authorUid,
    authorName: def.authorName,
    mediaUrl: makeSceneDataUri({ motif: def.motif, colors: def.colors, kicker: def.kicker }),
    mediaType: 'image',
    caption: def.caption,
    likes: def.likes,
    likeCount: def.likes.length,
    createdAt: def.createdAt,
    updatedAt: def.createdAt,
  }),
);

/** Tiny valid 1x1 transparent PNG used as the preview when no uploaded file URL exists. */
export const PLACEHOLDER_IMAGE =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

const DELTA_DEFS: Array<{
  id: string;
  authorUid: string;
  authorName: string;
  caption: string;
  colors: [string, string, string];
  kicker: string;
  likes: string[];
}> = [
  {
    id: 'post-delta-001',
    authorUid: 'uid-live-desk',
    authorName: 'BÃ n Tin Realtime',
    caption:
      '[Pusher delta] Tin má»›i: nhÃ³m tÃ¬nh nguyá»‡n vá»«a má»Ÿ thÃªm Ä‘iá»ƒm tiáº¿p nháº­n chá»©ng cá»© táº¡i ÄÃ  Náºµng. Má»i thÃ´ng tin Ä‘Æ°á»£c mÃ£ hÃ³a vÃ  kiá»ƒm chá»©ng trÆ°á»›c khi cÃ´ng bá»‘. #JusticeForHimassTanVuu',
    colors: ['#0f172a', '#0e7490', '#67e8f9'],
    kicker: 'TIN NHANH Â· ÄÃ€ Náº´NG',
    likes: ['uid-minh-anh'],
  },
  {
    id: 'post-delta-002',
    authorUid: 'uid-campaign-media',
    authorName: 'NhÃ³m Truyá»n thÃ´ng Chiáº¿n dá»‹ch',
    caption:
      '[Pusher delta] Báº£n tin 21:30: hÆ¡n 300 ngÆ°á»i Ä‘Ã£ tham gia tháº¯p náº¿n Ã´n hÃ²a táº¡i HÃ  Ná»™i. Cáº£m Æ¡n cá»™ng Ä‘á»“ng Ä‘Ã£ giá»¯ khÃ´ng gian an toÃ n vÃ  tÃ´n trá»ng phÃ¡p luáº­t.',
    colors: ['#1e1b4b', '#7c3aed', '#fbbf24'],
    kicker: 'Báº¢N TIN 21:30 Â· HÃ€ Ná»˜I',
    likes: ['uid-pv-hien', 'uid-hieu-student'],
  },
  {
    id: 'post-delta-003',
    authorUid: 'uid-factcheck-desk',
    authorName: 'Ban Kiá»ƒm chá»©ng Cá»™ng Ä‘á»“ng',
    caption:
      '[Pusher delta] Kiá»ƒm chá»©ng nhanh: Ä‘oáº¡n ghi Ã¢m má»›i lan truyá»n chÆ°a cÃ³ nguá»“n gá»‘c xÃ¡c thá»±c. Äá» nghá»‹ cá»™ng Ä‘á»“ng khÃ´ng chia sáº» cho Ä‘áº¿n khi cÃ³ káº¿t luáº­n kiá»ƒm chá»©ng.',
    colors: ['#0b1f2a', '#115e59', '#fda4af'],
    kicker: 'KIá»‚M CHá»¨NG NHANH',
    likes: [],
  },
];

/** Creates a fresh, schema-valid post authored by the current viewer (for offline fallbacks). */
export function createViewerPost(input: {
  caption: string;
  mediaUrl: string;
  mediaType?: Post['mediaType'];
  authorUid?: string;
  authorName?: string;
}): Post {
  const now = new Date().toISOString();
  const uid = input.authorUid ?? DEMO_VIEWER_UID;
  return postSchema.parse({
    _id: `post-local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    authorUid: uid,
    authorName: input.authorName ?? DEMO_VIEWER_NAME,
    mediaUrl: input.mediaUrl,
    mediaType: input.mediaType ?? 'image',
    caption: input.caption,
    likes: [],
    likeCount: 0,
    createdAt: now,
    updatedAt: now,
  });
}

let deltaCursor = 0;

/** Generates a realistic incoming post for the "Simulate Pusher Delta" button. */
export function createSimulatedDeltaPost(): Post {
  const def = DELTA_DEFS[deltaCursor % DELTA_DEFS.length] ?? DELTA_DEFS[0];
  deltaCursor += 1;
  if (!def) {
    throw new Error('No delta definitions available');
  }
  const now = new Date().toISOString();
  const index = deltaCursor;
  return postSchema.parse({
    _id: `${def.id}-${index}`,
    authorUid: def.authorUid,
    authorName: def.authorName,
    mediaUrl: makeSceneDataUri({ motif: 'press', colors: def.colors, kicker: def.kicker }),
    mediaType: 'image',
    caption: def.caption,
    likes: def.likes,
    likeCount: def.likes.length,
    createdAt: now,
    updatedAt: now,
  });
}
