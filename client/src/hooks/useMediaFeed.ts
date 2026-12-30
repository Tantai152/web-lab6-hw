import Pusher, { type Channel } from 'pusher-js';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  MOCK_POSTS,
  MOCK_STORIES,
  PLACEHOLDER_IMAGE,
  createSimulatedDeltaPost,
  createViewerPost,
} from '../data/mockFeed';
import {
  createPostInputSchema,
  createPostResponseSchema,
  feedResponseSchema,
  likeResponseSchema,
  postSchema,
  signRequestSchema,
  signResponseSchema,
  uploadFileSchema,
  type MediaType,
  type Post,
  type SignResponse,
  type Story,
} from '../schemas/post.schema';

export const PUSHER_CHANNEL = 'justice-himass-tan-vuu';
export const PUSHER_NEW_POST_EVENT = 'new-post';

const MAX_INLINE_UPLOAD_BYTES = 8 * 1024 * 1024; // larger files use a tiny placeholder offline

export type UploadPhase = 'idle' | 'validating' | 'signing' | 'uploading' | 'saving' | 'done' | 'error';

export interface UploadState {
  phase: UploadPhase;
  /** 0..100 â€” real progress while uploading, eased steps during simulation. */
  progress: number;
  message: string;
  error: string | null;
}

export interface UseMediaFeedOptions {
  apiUrl: string;
  /** Firebase ID token (or demo token). `null` = signed out, so the API would answer 401. */
  token: string | null;
  viewerUid: string;
  viewerName: string;
  pusherKey?: string | undefined;
  pusherCluster?: string | undefined;
}

export interface UseMediaFeedResult {
  posts: Post[];
  stories: Story[];
  feedSource: 'loading' | 'api' | 'mock';
  feedNotice: string;
  syncMode: 'local' | 'pusher';
  syncNotice: string;
  lastDelta: { id: string; authorName: string; at: number } | null;
  bookmarkedIds: ReadonlySet<string>;
  upload: UploadState;
  reloadFeed: () => void;
  toggleLike: (postId: string) => Promise<void>;
  toggleBookmark: (postId: string) => void;
  simulatePusherDelta: () => Post;
  uploadAndCreatePost: (file: File, caption: string) => Promise<Post | null>;
  resetUpload: () => void;
}

const IDLE_UPLOAD: UploadState = {
  phase: 'idle',
  progress: 0,
  message: 'ChÆ°a cÃ³ tá»‡p nÃ o Ä‘Æ°á»£c táº£i lÃªn.',
  error: null,
};

function isNetworkFailure(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return (
    error instanceof TypeError ||
    /failed to fetch|networkerror|load failed|err_connection_refused|fetch failed/i.test(error.message)
  );
}

function mediaTypeFromMime(mime: string): MediaType {
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  return 'image';
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.onerror = () => reject(reader.error ?? new Error('KhÃ´ng Ä‘á»c Ä‘Æ°á»£c tá»‡p'));
    reader.readAsDataURL(file);
  });
}

function buildLocalSignedResponse(file: File, caption: string): SignResponse {
  // Deterministic, schema-valid mock of POST /api/v2/media/sign when the API is unreachable.
  const ext = file.name.includes('.') ? (file.name.split('.').pop() ?? 'bin') : 'bin';
  const now = Date.now();
  return signResponseSchema.parse({
    provider: 'r2',
    mode: 'hmac-local',
    key: `posts/offline/${now}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '-')}`,
    uploadUrl: null,
    method: 'PUT',
    headers: { 'Content-Type': file.type },
    publicUrl: '',
    expiresIn: 300,
    expiresAt: new Date(now + 300_000).toISOString(),
    signature: `offline-${now.toString(16).padStart(16, '0')}-${caption.length.toString(16).padStart(4, '0')}-${ext}`,
    signatureAlgorithm: 'HMAC-SHA256',
  });
}

interface XhrUploadResult {
  status: number;
  body: string;
}

/**
 * Native browser FormData upload via XMLHttpRequest so we get real upload progress events.
 * Content-Type is deliberately NOT set: the browser adds `multipart/form-data; boundary=â€¦`.
 */
function xhrFormDataUpload(
  url: string,
  formData: FormData,
  onProgress: (ratio: number) => void,
): Promise<XhrUploadResult> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.min(1, event.loaded / event.total));
      }
    };
    xhr.onload = () => resolve({ status: xhr.status, body: xhr.responseText });
    xhr.onerror = () => reject(new Error('XHR network error'));
    xhr.ontimeout = () => reject(new Error('XHR timeout'));
    xhr.timeout = 20_000;
    xhr.send(formData);
  });
}

function prependUnique(list: Post[], incoming: Post): Post[] {
  if (list.some((post) => post._id === incoming._id)) return list;
  return [incoming, ...list];
}

export function useMediaFeed(options: UseMediaFeedOptions): UseMediaFeedResult {
  const { apiUrl, token, viewerUid, viewerName, pusherKey, pusherCluster } = options;

  const [posts, setPosts] = useState<Post[]>([]);
  const [feedSource, setFeedSource] = useState<'loading' | 'api' | 'mock'>('loading');
  const [feedNotice, setFeedNotice] = useState('Äang táº£i feedâ€¦');
  const [syncMode, setSyncMode] = useState<'local' | 'pusher'>('local');
  const [syncNotice, setSyncNotice] = useState(
    'Cháº¿ Ä‘á»™ delta cá»¥c bá»™: nÃºt â€œSimulate Pusher Deltaâ€ sáº½ mÃ´ phá»ng sá»± kiá»‡n realtime.',
  );
  const [lastDelta, setLastDelta] = useState<{ id: string; authorName: string; at: number } | null>(null);
  const [bookmarkedIds, setBookmarkedIds] = useState<ReadonlySet<string>>(() => new Set<string>());
  const [upload, setUpload] = useState<UploadState>(IDLE_UPLOAD);
  const [reloadNonce, setReloadNonce] = useState(0);

  const feedSourceRef = useRef(feedSource);
  feedSourceRef.current = feedSource;
  const postsRef = useRef(posts);
  postsRef.current = posts;
  const mountedRef = useRef(true);
  const timersRef = useRef<number[]>([]);

  // Clear any in-flight upload simulator timers on unmount.
  useEffect(() => {
    mountedRef.current = true;
    const timers = timersRef.current;
    return () => {
      mountedRef.current = false;
      for (const id of timers) window.clearInterval(id);
      timers.length = 0;
    };
  }, []);

  const prependPost = useCallback((incoming: Post) => {
    setPosts((prev) => prependUnique(prev, incoming));
  }, []);

  // ---- Feed loading: API first, mock fallback on any network/HTTP failure ----
  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    const fallbackToMock = (notice: string) => {
      if (cancelled) return;
      setPosts(MOCK_POSTS);
      setFeedSource('mock');
      setFeedNotice(notice);
    };

    async function loadFeed() {
      if (!token) {
        fallbackToMock(
          'ChÆ°a cÃ³ Bearer token: API sáº½ tráº£ 401 cho má»i request, nÃªn Ä‘ang hiá»ƒn thá»‹ mock feed offline.',
        );
        return;
      }

      setFeedSource('loading');
      setFeedNotice('Äang Ä‘á»“ng bá»™ feed tá»« APIâ€¦');

      try {
        const response = await fetch(`${apiUrl}/api/posts?limit=30`, {
          method: 'GET',
          headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
          signal: controller.signal,
        });

        if (!response.ok) {
          const reason =
            response.status === 401
              ? 'API tráº£ 401 Unauthorized (Bearer token khÃ´ng há»£p lá»‡ hoáº·c Firebase Admin chÆ°a cáº¥u hÃ¬nh)'
              : `API tráº£ HTTP ${response.status}`;
          fallbackToMock(`${reason} â€” Ä‘ang dÃ¹ng mock feed offline.`);
          return;
        }

        const parsed = feedResponseSchema.safeParse(await response.json());
        if (!parsed.success) {
          fallbackToMock('Pháº£n há»“i API khÃ´ng Ä‘Ãºng schema â€” Ä‘ang dÃ¹ng mock feed offline.');
          return;
        }
        if (cancelled) return;

        setPosts(parsed.data.posts);
        setFeedSource('api');
        setFeedNotice(
          parsed.data.posts.length > 0
            ? `ÄÃ£ Ä‘á»“ng bá»™ ${parsed.data.posts.length} bÃ i Ä‘Äƒng tá»« API.`
            : 'API Ä‘Ã£ káº¿t ná»‘i nhÆ°ng chÆ°a cÃ³ bÃ i Ä‘Äƒng nÃ o â€” hÃ£y táº£i lÃªn bÃ i Ä‘áº§u tiÃªn.',
        );
      } catch (error) {
        if (controller.signal.aborted || cancelled) return;
        fallbackToMock(
          isNetworkFailure(error)
            ? 'KhÃ´ng káº¿t ná»‘i Ä‘Æ°á»£c API (ERR_CONNECTION_REFUSED) â€” Ä‘ang dÃ¹ng mock feed vÃ  Ä‘á»“ng bá»™ cá»¥c bá»™.'
            : 'KhÃ´ng táº£i Ä‘Æ°á»£c feed tá»« API â€” Ä‘ang dÃ¹ng mock feed offline.',
        );
      }
    }

    void loadFeed();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [apiUrl, token, reloadNonce]);

  // ---- Pusher delta sync with full teardown on cleanup ----
  useEffect(() => {
    if (!pusherKey || !pusherCluster || !token) {
      setSyncMode('local');
      setSyncNotice(
        'Cháº¿ Ä‘á»™ delta cá»¥c bá»™: nÃºt â€œSimulate Pusher Deltaâ€ sáº½ mÃ´ phá»ng sá»± kiá»‡n realtime (chÆ°a cáº¥u hÃ¬nh Pusher hoáº·c chÆ°a Ä‘Äƒng nháº­p).',
      );
      return;
    }

    let pusher: Pusher | null = null;
    let channel: Channel | null = null;

    try {
      pusher = new Pusher(pusherKey, { cluster: pusherCluster, forceTLS: true });
      channel = pusher.subscribe(PUSHER_CHANNEL);

      channel.bind('pusher:subscription_succeeded', () => {
        setSyncMode('pusher');
        setSyncNotice(`ÄÃ£ káº¿t ná»‘i Pusher Â· kÃªnh ${PUSHER_CHANNEL} Â· sá»± kiá»‡n â€œ${PUSHER_NEW_POST_EVENT}â€.`);
      });
      channel.bind('pusher:subscription_error', () => {
        setSyncMode('local');
        setSyncNotice('KhÃ´ng Ä‘Äƒng kÃ½ Ä‘Æ°á»£c kÃªnh Pusher â€” chuyá»ƒn sang cháº¿ Ä‘á»™ delta cá»¥c bá»™.');
      });
      channel.bind(PUSHER_NEW_POST_EVENT, (payload: unknown) => {
        const parsed = postSchema.safeParse(payload);
        if (!parsed.success) return;
        prependPost(parsed.data);
        setLastDelta({ id: parsed.data._id, authorName: parsed.data.authorName, at: Date.now() });
      });
    } catch {
      setSyncMode('local');
      setSyncNotice('KhÃ´ng khá»Ÿi táº¡o Ä‘Æ°á»£c Pusher â€” chuyá»ƒn sang cháº¿ Ä‘á»™ delta cá»¥c bá»™.');
    }

    return () => {
      // Mandatory cleanup: drop every binding before disconnecting the socket.
      if (channel) {
        channel.unbind_all();
      }
      if (pusher) {
        if (channel) pusher.unsubscribe(PUSHER_CHANNEL);
        pusher.disconnect();
      }
      pusher = null;
      channel = null;
    };
  }, [pusherKey, pusherCluster, token, prependPost]);

  // ---- Optimistic Like toggle (reconciled with the API when online) ----
  const toggleLike = useCallback(
    async (postId: string) => {
      const current = postsRef.current.find((post) => post._id === postId);
      if (!current) return;

      const wasLiked = current.likes.includes(viewerUid);
      const optimisticLikes = wasLiked
        ? current.likes.filter((uid) => uid !== viewerUid)
        : [...current.likes, viewerUid];

      const applyLikes = (likes: string[], likeCount?: number) => {
        setPosts((prev) =>
          prev.map((post) =>
            post._id === postId
              ? { ...post, likes, likeCount: likeCount ?? likes.length }
              : post,
          ),
        );
      };

      applyLikes(optimisticLikes);

      const isApiPost = feedSourceRef.current === 'api' && token !== null;
      const isPersistedId = /^[a-f0-9]{24}$/i.test(postId);
      if (!isApiPost || !isPersistedId) {
        // Mock/local post: optimistic state is the source of truth.
        return;
      }

      try {
        const response = await fetch(`${apiUrl}/api/posts/${postId}/like`, {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
        });

        if (!response.ok) {
          // Server rejected the mutation: roll the optimistic update back.
          applyLikes(current.likes, current.likes.length);
          if (mountedRef.current) {
            setFeedNotice(`KhÃ´ng Ä‘á»“ng bá»™ Ä‘Æ°á»£c lÆ°á»£t thÃ­ch (HTTP ${response.status}) â€” Ä‘Ã£ hoÃ n tÃ¡c.`);
          }
          return;
        }

        const parsed = likeResponseSchema.safeParse(await response.json());
        if (parsed.success && mountedRef.current) {
          const serverLikes = parsed.data.post?.likes ?? optimisticLikes;
          applyLikes(serverLikes, parsed.data.likeCount);
        }
      } catch (error) {
        // Network failure: keep the optimistic update and surface an offline notice.
        if (mountedRef.current) {
          setFeedNotice(
            isNetworkFailure(error)
              ? 'Máº¥t káº¿t ná»‘i khi thÃ­ch bÃ i â€” Ä‘Ã£ giá»¯ cáº­p nháº­t optimistic táº¡i mÃ¡y.'
              : 'Lá»—i khÃ´ng xÃ¡c Ä‘á»‹nh khi thÃ­ch bÃ i â€” Ä‘Ã£ giá»¯ cáº­p nháº­t optimistic.',
          );
        }
      }
    },
    [apiUrl, token, viewerUid],
  );

  const toggleBookmark = useCallback((postId: string) => {
    setBookmarkedIds((prev) => {
      const next = new Set(prev);
      if (next.has(postId)) {
        next.delete(postId);
      } else {
        next.add(postId);
      }
      return next;
    });
  }, []);

  const simulatePusherDelta = useCallback((): Post => {
    const incoming = createSimulatedDeltaPost();
    setPosts((prev) => prependUnique(prev, incoming));
    setLastDelta({ id: incoming._id, authorName: incoming.authorName, at: Date.now() });
    return incoming;
  }, []);

  const resetUpload = useCallback(() => {
    setUpload(IDLE_UPLOAD);
  }, []);

  const reloadFeed = useCallback(() => {
    setReloadNonce((value) => value + 1);
  }, []);

  const runSimulatedProgress = useCallback((from: number, to: number, durationMs: number): Promise<void> => {
    return new Promise((resolve) => {
      const stepMs = 90;
      const steps = Math.max(1, Math.round(durationMs / stepMs));
      let step = 0;
      const timer = window.setInterval(() => {
        step += 1;
        const t = Math.min(1, step / steps);
        const eased = 1 - Math.pow(1 - t, 2); // ease-out for a natural progress feel
        if (mountedRef.current) {
          setUpload((prev) => ({
            ...prev,
            progress: Math.max(0, Math.min(100, Math.round(from + (to - from) * eased))),
          }));
        }
        if (t >= 1) {
          window.clearInterval(timer);
          timersRef.current = timersRef.current.filter((id) => id !== timer);
          resolve();
        }
      }, stepMs);
      timersRef.current.push(timer);
    });
  }, []);

  // ---- 3-step upload: 1) sign  2) FormData upload (0â†’100%)  3) save metadata ----
  const uploadAndCreatePost = useCallback(
    async (file: File, rawCaption: string): Promise<Post | null> => {
      const fail = (error: string): null => {
        if (mountedRef.current) {
          setUpload({ phase: 'error', progress: 0, message: 'Táº£i lÃªn tháº¥t báº¡i.', error });
        }
        return null;
      };

      if (mountedRef.current) {
        setUpload({ phase: 'validating', progress: 0, message: 'Äang kiá»ƒm tra tá»‡p vÃ  chÃº thÃ­châ€¦', error: null });
      }

      // --- Validation (Zod) ---
      const parsedFile = uploadFileSchema.safeParse(file);
      if (!parsedFile.success) {
        return fail(parsedFile.error.issues[0]?.message ?? 'Tá»‡p khÃ´ng há»£p lá»‡.');
      }

      const mediaType = mediaTypeFromMime(file.type);
      const parsedInput = createPostInputSchema.safeParse({
        mediaUrl: PLACEHOLDER_IMAGE, // real URL is substituted after upload
        mediaType,
        caption: rawCaption,
      });
      if (!parsedInput.success) {
        return fail(parsedInput.error.issues[0]?.message ?? 'ChÃº thÃ­ch khÃ´ng há»£p lá»‡.');
      }
      const caption = parsedInput.data.caption;

      // --- Step 1: request a short-lived signed upload ---
      if (mountedRef.current) {
        setUpload({
          phase: 'signing',
          progress: 5,
          message: 'BÆ°á»›c 1/3 Â· Xin chá»¯ kÃ½ táº£i lÃªn ngáº¯n háº¡n (â‰¤ 300 giÃ¢y)â€¦',
          error: null,
        });
      }

      const signPayload = signRequestSchema.parse({
        fileName: file.name,
        contentType: file.type,
        sizeBytes: file.size,
      });

      let signed: SignResponse;
      let offlineNotice = '';

      if (token) {
        try {
          const response = await fetch(`${apiUrl}/api/v2/media/sign`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify(signPayload),
          });
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          const parsedSigned = signResponseSchema.safeParse(await response.json());
          if (!parsedSigned.success) throw new Error('invalid sign response');
          signed = parsedSigned.data;
        } catch {
          signed = buildLocalSignedResponse(file, caption);
          offlineNotice =
            'KhÃ´ng gá»i Ä‘Æ°á»£c API kÃ½ upload â€” Ä‘Ã£ dÃ¹ng chá»¯ kÃ½ mÃ´ phá»ng vÃ  tiáº¿n trÃ¬nh táº£i lÃªn trong trÃ¬nh duyá»‡t.';
        }
      } else {
        signed = buildLocalSignedResponse(file, caption);
        offlineNotice =
          'ChÆ°a cÃ³ Bearer token nÃªn bá» qua API kÃ½ upload â€” mÃ´ phá»ng kÃ½ HMAC-SHA256 vÃ  táº£i lÃªn trong trÃ¬nh duyá»‡t.';
      }

      if (!mountedRef.current) return null;

      // --- Step 2: native FormData upload with real-time progress ---
      setUpload({
        phase: 'uploading',
        progress: 10,
        message: 'BÆ°á»›c 2/3 Â· Äang táº£i media lÃªn báº±ng FormDataâ€¦',
        error: null,
      });

      const formData = new FormData();
      formData.append('file', file, file.name);
      formData.append('key', signed.key);
      formData.append('signatureAlgorithm', signed.signatureAlgorithm);
      formData.append('expiresAt', signed.expiresAt);
      formData.append('Content-Type', file.type);
      if (signed.cloudinary) {
        // Cloudinary signed upload params (signature binds public_id + timestamp).
        formData.append('api_key', signed.cloudinary.apiKey);
        formData.append('timestamp', String(signed.cloudinary.timestamp));
        formData.append('public_id', signed.cloudinary.publicId);
        formData.append('signature', signed.cloudinary.signature);
      } else {
        // R2/S3/local binding: HMAC-SHA256 over key + Content-Type + expiry.
        formData.append('signature', signed.signature);
      }

      let uploadedUrl = signed.publicUrl;

      if (signed.mode === 'cloudinary-signed' && signed.uploadUrl) {
        try {
          const result = await xhrFormDataUpload(signed.uploadUrl, formData, (ratio) => {
            if (!mountedRef.current) return;
            setUpload((prev) => ({ ...prev, progress: Math.round(10 + ratio * 75) }));
          });
          if (result.status < 200 || result.status >= 300) throw new Error(`HTTP ${result.status}`);
          try {
            const body = JSON.parse(result.body) as { secure_url?: string };
            if (typeof body.secure_url === 'string' && body.secure_url) uploadedUrl = body.secure_url;
          } catch {
            // keep signed.publicUrl when the body is not JSON
          }
        } catch {
          offlineNotice =
            'Upload FormData tá»›i Cloudinary tháº¥t báº¡i â€” Ä‘Ã£ mÃ´ phá»ng tiáº¿n trÃ¬nh vÃ  giá»¯ tá»‡p cá»¥c bá»™.';
          await runSimulatedProgress(10, 85, 1400);
        }
      } else {
        // Offline/local mode: FormData is already assembled; simulate chunked upload progress.
        void formData;
        await runSimulatedProgress(10, 85, 1400);
      }

      if (!mountedRef.current) return null;

      // Resolve a durable media URL: CDN URL from signer, else inline data URL for offline demo.
      if (!uploadedUrl) {
        try {
          if (file.size <= MAX_INLINE_UPLOAD_BYTES) {
            const dataUrl = await readFileAsDataUrl(file);
            if (dataUrl.startsWith('data:')) uploadedUrl = dataUrl;
          }
        } catch {
          uploadedUrl = '';
        }
        if (!uploadedUrl) uploadedUrl = PLACEHOLDER_IMAGE;
      }

      // --- Step 3: optimistic prepend + persist metadata ---
      setUpload({
        phase: 'saving',
        progress: 92,
        message: 'BÆ°á»›c 3/3 Â· LÆ°u bÃ i Ä‘Äƒng (optimistic) vÃ  Ä‘á»“ng bá»™ metadataâ€¦',
        error: null,
      });

      const optimistic = createViewerPost({
        caption,
        mediaUrl: uploadedUrl,
        mediaType,
        authorUid: viewerUid,
        authorName: viewerName,
      });
      prependPost(optimistic);

      let finalPost = optimistic;

      // Offline demo posts carry an inline data: URL, which the API (correctly) does not
      // accept as a mediaUrl — skip the metadata POST and keep the optimistic post locally.
      if (token && !uploadedUrl.startsWith('data:')) {
        try {
          const response = await fetch(`${apiUrl}/api/posts`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ mediaUrl: uploadedUrl, mediaType, caption }),
          });
          if (response.ok) {
            const parsed = createPostResponseSchema.safeParse(await response.json());
            if (parsed.success) {
              const saved = parsed.data.post;
              finalPost = saved;
              setPosts((prev) =>
                prev.some((post) => post._id === saved._id)
                  ? prev.filter((post) => post._id !== optimistic._id)
                  : prev.map((post) => (post._id === optimistic._id ? saved : post)),
              );
            }
          } else {
            offlineNotice = `LÆ°u bÃ i trÃªn API tháº¥t báº¡i (HTTP ${response.status}) â€” Ä‘Ã£ giá»¯ bÃ i Ä‘Äƒng optimistic.`;
          }
        } catch (error) {
          offlineNotice = isNetworkFailure(error)
            ? 'KhÃ´ng káº¿t ná»‘i Ä‘Æ°á»£c API khi lÆ°u bÃ i â€” Ä‘Ã£ giá»¯ bÃ i Ä‘Äƒng optimistic trong phiÃªn.'
            : 'Lá»—i khi lÆ°u bÃ i â€” Ä‘Ã£ giá»¯ bÃ i Ä‘Äƒng optimistic.';
        }
      }

      if (!mountedRef.current) return finalPost;

      setUpload({
        phase: 'done',
        progress: 100,
        message: offlineNotice
          ? `HoÃ n táº¥t 3/3 Â· BÃ i Ä‘Äƒng Ä‘Ã£ Ä‘Æ°á»£c thÃªm (optimistic). ${offlineNotice}`
          : 'HoÃ n táº¥t 3/3 Â· BÃ i Ä‘Äƒng Ä‘Ã£ Ä‘Æ°á»£c lÆ°u vÃ  Ä‘á»“ng bá»™.',
        error: null,
      });

      if (offlineNotice) {
        setFeedNotice(offlineNotice);
      }
      return finalPost;
    },
    [apiUrl, token, viewerUid, viewerName, prependPost, runSimulatedProgress],
  );

  return {
    posts,
    stories: MOCK_STORIES,
    feedSource,
    feedNotice,
    syncMode,
    syncNotice,
    lastDelta,
    bookmarkedIds,
    upload,
    reloadFeed,
    toggleLike,
    toggleBookmark,
    simulatePusherDelta,
    uploadAndCreatePost,
    resetUpload,
  };
}
