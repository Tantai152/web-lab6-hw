import { useCallback, useState } from 'react';
import { MediaUploader } from './components/MediaUploader';
import { PostCard } from './components/PostCard';
import { StoriesCarousel } from './components/StoriesCarousel';
import { DEMO_VIEWER_NAME, DEMO_VIEWER_UID } from './data/mockFeed';
import { useMediaFeed } from './hooks/useMediaFeed';
import { isFirebaseConfigured, signInWithFirebase, signOutFromFirebase } from './lib/firebase';

const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/+$/, '');
const PUSHER_KEY = import.meta.env.VITE_PUSHER_KEY || undefined;
const PUSHER_CLUSTER = import.meta.env.VITE_PUSHER_CLUSTER || undefined;

interface Session {
  token: string | null;
  uid: string;
  name: string;
  mode: 'guest' | 'demo' | 'firebase';
}

const GUEST_SESSION: Session = {
  token: null,
  uid: DEMO_VIEWER_UID,
  name: DEMO_VIEWER_NAME,
  mode: 'guest',
};

interface ProbeState {
  status: 'idle' | 'loading' | 'done';
  ok: boolean | null;
  text: string;
}

const IDLE_PROBE: ProbeState = { status: 'idle', ok: null, text: '' };

export default function App() {
  const [session, setSession] = useState<Session>(GUEST_SESSION);
  const [authBusy, setAuthBusy] = useState(false);
  const [probe, setProbe] = useState<ProbeState>(IDLE_PROBE);

  const feed = useMediaFeed({
    apiUrl: API_URL,
    token: session.token,
    viewerUid: session.uid,
    viewerName: session.name,
    pusherKey: PUSHER_KEY,
    pusherCluster: PUSHER_CLUSTER,
  });

  const handleToggleAuth = useCallback(async () => {
    if (authBusy) return;
    setAuthBusy(true);
    setProbe(IDLE_PROBE);

    if (session.token) {
      await signOutFromFirebase();
      setSession(GUEST_SESSION);
      setAuthBusy(false);
      return;
    }

    const firebaseSession = await signInWithFirebase();
    if (firebaseSession) {
      setSession({
        token: firebaseSession.token,
        uid: firebaseSession.uid,
        name: firebaseSession.displayName,
        mode: 'firebase',
      });
    } else {
      setSession({
        token: `demo.${Date.now().toString(36)}.justice-bearer-token`,
        uid: DEMO_VIEWER_UID,
        name: DEMO_VIEWER_NAME,
        mode: 'demo',
      });
    }
    setAuthBusy(false);
  }, [authBusy, session.token]);

  const handleProbeApi = useCallback(async () => {
    const hasToken = session.token !== null;
    setProbe({
      status: 'loading',
      ok: null,
      text: hasToken
        ? `Đang gọi GET ${API_URL}/api/posts?limit=1 kèm Bearer token…`
        : `Đang gọi GET ${API_URL}/api/posts?limit=1 không kèm Authorization…`,
    });

    const headers: Record<string, string> = { Accept: 'application/json' };
    if (session.token) headers.Authorization = `Bearer ${session.token}`;

    try {
      const response = await fetch(`${API_URL}/api/posts?limit=1`, { headers });
      if (response.status === 401) {
        setProbe({
          status: 'done',
          ok: false,
          text: 'HTTP 401 Unauthorized — thiếu hoặc sai Bearer token. Server từ chối request.',
        });
      } else if (response.ok) {
        setProbe({
          status: 'done',
          ok: true,
          text: `HTTP ${response.status} — Bearer token hợp lệ, API trả dữ liệu thành công.`,
        });
      } else {
        setProbe({
          status: 'done',
          ok: false,
          text: `HTTP ${response.status} ${response.statusText || ''} — API phản hồi lỗi.`.trim(),
        });
      }
    } catch {
      setProbe({
        status: 'done',
        ok: false,
        text: hasToken
          ? 'ERR_CONNECTION_REFUSED — không có backend local. Client tự chuyển sang mock feed và đồng bộ cục bộ.'
          : 'ERR_CONNECTION_REFUSED — không có backend local. Khi backend chạy, request thiếu Bearer token sẽ nhận HTTP 401.',
      });
    }
  }, [session.token]);

  const handleSimulateDelta = useCallback(() => {
    feed.simulatePusherDelta();
  }, [feed]);

  const sessionLabel =
    session.mode === 'firebase'
      ? 'Firebase Anonymous — ID token thật'
      : session.mode === 'demo'
        ? 'Demo — Bearer token mô phỏng'
        : 'Khách — chưa có Bearer token';
  const authHeader = session.token
    ? `Bearer ${session.token.length > 26 ? `${session.token.slice(0, 26)}…` : session.token}`
    : '(không gửi Authorization)';

  return (
    <div className="app" id="top">
      <a className="skip-link" href="#feed">
        Bỏ qua để đến bảng tin
      </a>

      <header className="site-header">
        <div className="site-header__inner">
          <a className="brand" href="#top">
            <span className="brand__mark" aria-hidden="true">
              #
            </span>
            <span className="brand__text">
              <span className="brand__title">JusticeForHimassTanVuu</span>
              <span className="brand__sub">Nền tảng truyền thông cộng đồng</span>
            </span>
          </a>

          <div className="site-header__actions">
            <button type="button" className="btn btn--ghost" onClick={handleSimulateDelta}>
              <span aria-hidden="true">⚡</span> Simulate Pusher Delta
            </button>
            <button
              type="button"
              className={session.token ? 'btn btn--auth is-on' : 'btn btn--auth'}
              onClick={() => void handleToggleAuth()}
              aria-pressed={session.token !== null}
              disabled={authBusy}
            >
              {authBusy ? 'Đang xử lý…' : session.token ? 'Đăng xuất' : 'Đăng nhập demo'}
            </button>
          </div>
        </div>
      </header>

      <main className="page">
        <section className="hero" aria-labelledby="hero-title">
          <ul className="hero__chips" aria-label="Điểm nổi bật kỹ thuật">
            <li className="chip">Realtime delta-sync</li>
            <li className="chip">Upload FormData 3 bước</li>
            <li className="chip">WCAG 2.2 AA</li>
            <li className="chip">Offline-ready</li>
          </ul>
          <h1 id="hero-title" className="hero__title">
            Công lý cho <span>Himass Tan Vuu</span> — tiếng nói cộng đồng không bị lãng quên.
          </h1>
          <p className="hero__lead">
            Mỗi câu chuyện, mỗi bài đăng là một mảnh ghép của sự thật. Chia sẻ có trách nhiệm, kiểm chứng
            trước khi lan truyền, và cùng theo đuổi một quá trình minh bạch.
          </p>
          <dl className="hero__stats">
            <div className="stat">
              <dt>Câu chuyện</dt>
              <dd>{feed.stories.length} đang diễn ra</dd>
            </div>
            <div className="stat">
              <dt>Đồng bộ</dt>
              <dd>{feed.syncMode === 'pusher' ? 'Pusher trực tiếp' : 'Delta mô phỏng'}</dd>
            </div>
            <div className="stat">
              <dt>Chữ ký upload</dt>
              <dd>HMAC · tối đa 300 giây</dd>
            </div>
          </dl>
        </section>

        <StoriesCarousel stories={feed.stories} />

        <div className="layout">
          <section className="feed" id="feed" aria-labelledby="feed-title">
            <div className="section-heading">
              <div>
                <p className="eyebrow">Bảng tin cộng đồng</p>
                <h2 id="feed-title" className="section-title">
                  Bài đăng mới nhất
                </h2>
              </div>
              <div className="feed__tools">
                <span className="pill" data-source={feed.feedSource}>
                  {feed.feedSource === 'api'
                    ? 'Nguồn: API'
                    : feed.feedSource === 'mock'
                      ? 'Nguồn: mock offline'
                      : 'Đang tải…'}
                </span>
                <button type="button" className="btn btn--ghost btn--sm" onClick={feed.reloadFeed}>
                  Tải lại
                </button>
              </div>
            </div>

            <p className="feed__notice" role="status" aria-live="polite">
              {feed.feedNotice}
            </p>

            {feed.feedSource === 'loading' ? (
              <div className="feed__skeleton" role="status" aria-live="polite">
                <span className="visually-hidden">Đang tải bài đăng…</span>
                {[0, 1, 2].map((index) => (
                  <div key={index} className="skeleton-card" aria-hidden="true">
                    <div className="skeleton skeleton--header" />
                    <div className="skeleton skeleton--media" />
                    <div className="skeleton skeleton--line" />
                    <div className="skeleton skeleton--line skeleton--short" />
                  </div>
                ))}
              </div>
            ) : feed.posts.length === 0 ? (
              <div className="empty-state">
                <h3>Chưa có bài đăng nào</h3>
                <p>Hãy là người đầu tiên chia sẻ câu chuyện của bạn bằng biểu mẫu tải lên.</p>
              </div>
            ) : (
              <ul className="feed__list">
                {feed.posts.map((post) => (
                  <li key={post._id}>
                    <PostCard
                      post={post}
                      viewerUid={session.uid}
                      bookmarked={feed.bookmarkedIds.has(post._id)}
                      onToggleLike={feed.toggleLike}
                      onToggleBookmark={feed.toggleBookmark}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>

          <aside className="sidebar" aria-label="Tải lên và trạng thái kết nối">
            <MediaUploader
              upload={feed.upload}
              onSubmit={feed.uploadAndCreatePost}
              onReset={feed.resetUpload}
            />

            <section className="panel status-panel" aria-labelledby="status-title">
              <div className="panel__heading">
                <p className="eyebrow">Xác thực &amp; đồng bộ</p>
                <h2 id="status-title" className="panel__title">
                  Trạng thái phiên
                </h2>
              </div>

              <dl className="status-list">
                <div>
                  <dt>Phiên đăng nhập</dt>
                  <dd>
                    <span
                      className={session.token ? 'status-dot status-dot--on' : 'status-dot status-dot--off'}
                      aria-hidden="true"
                    />
                    {sessionLabel}
                  </dd>
                </div>
                <div>
                  <dt>Authorization header</dt>
                  <dd>
                    <code className="token-chip">{authHeader}</code>
                  </dd>
                </div>
                <div>
                  <dt>Firebase Modular SDK</dt>
                  <dd>
                    {isFirebaseConfigured
                      ? 'Đã cấu hình — đăng nhập ẩn danh lấy ID token thật.'
                      : 'Chưa cấu hình VITE_FIREBASE_* — dùng Bearer token demo.'}
                  </dd>
                </div>
                <div>
                  <dt>Realtime</dt>
                  <dd>
                    <span
                      className={feed.syncMode === 'pusher' ? 'status-dot status-dot--on' : 'status-dot status-dot--local'}
                      aria-hidden="true"
                    />
                    {feed.syncMode === 'pusher' ? 'Pusher đã kết nối' : 'Delta cục bộ (mô phỏng)'}
                  </dd>
                </div>
              </dl>

              <p className="status-panel__note">
                Mọi route <code>/api/posts</code> và <code>/api/v2/media/sign</code> đều được bảo vệ bởi
                Firebase Bearer guard. Thiếu hoặc sai token → <strong>HTTP 401</strong>.
              </p>

              <button
                type="button"
                className="btn btn--ghost btn--block"
                onClick={() => void handleProbeApi()}
                disabled={probe.status === 'loading'}
              >
                {probe.status === 'loading' ? 'Đang kiểm tra…' : 'Thử gọi GET /api/posts'}
              </button>

              {probe.status !== 'idle' ? (
                <p
                  className={
                    probe.status === 'done' && probe.ok ? 'probe-result probe-result--ok' : 'probe-result probe-result--fail'
                  }
                  role="status"
                  aria-live="polite"
                >
                  {probe.text}
                </p>
              ) : null}

              <p className="status-panel__sync" role="status" aria-live="polite">
                {feed.syncNotice}
              </p>
              {feed.lastDelta ? (
                <p className="status-panel__delta" role="status" aria-live="polite">
                  Delta mới nhất: <strong>{feed.lastDelta.authorName}</strong> ·{' '}
                  <code>{feed.lastDelta.id}</code>
                </p>
              ) : null}
            </section>
          </aside>
        </div>
      </main>

      <footer className="site-footer">
        <p>
          <strong>#JusticeForHimassTanVuu</strong> — Lab 6 · Homework 1. Nội dung và hình ảnh minh họa phục vụ
          bài tập, không phải thông tin báo chí đã xác minh.
        </p>
        <p>Express 5 · Mongoose 8 · React 19 · Vite 5 · Pusher Channels · Firebase Modular SDK</p>
      </footer>
    </div>
  );
}
