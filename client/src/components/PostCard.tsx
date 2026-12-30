import { useId, type ReactNode } from 'react';
import type { Post } from '../schemas/post.schema';
import { formatCount, formatFullDateTime, formatRelativeTime, getInitials } from '../utils/format';

interface PostCardProps {
  post: Post;
  viewerUid: string;
  bookmarked: boolean;
  onToggleLike: (postId: string) => void | Promise<void>;
  onToggleBookmark: (postId: string) => void;
}

function HeartIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      width="20"
      height="20"
      aria-hidden="true"
      focusable="false"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.6l-1-1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21.2l7.8-7.8 1-1a5.5 5.5 0 0 0 0-7.8Z" />
    </svg>
  );
}

function BookmarkIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      width="20"
      height="20"
      aria-hidden="true"
      focusable="false"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4.2L5 21V4a1 1 0 0 1 1-1Z" />
    </svg>
  );
}

/** Wraps hashtags in a highlighted span while leaving the rest of the caption untouched. */
function renderCaption(caption: string): ReactNode {
  return caption.split(/(#[\p{L}\p{N}_]+)/gu).map((part, index) =>
    part.startsWith('#') ? (
      <span key={`${part}-${index}`} className="post-card__hashtag">
        {part}
      </span>
    ) : (
      <span key={`text-${index}`}>{part}</span>
    ),
  );
}

function PostMedia({ post }: { post: Post }) {
  const mediaUrl = post.mediaUrl;
  const isInlineImage = mediaUrl.startsWith('data:image/');
  const altText = `Media trong bài đăng của ${post.authorName}`;

  if (post.mediaType === 'video' && !isInlineImage) {
    return (
      <video className="post-card__media" src={mediaUrl || undefined} controls preload="metadata" playsInline>
        Trình duyệt của bạn không hỗ trợ phát video.
      </video>
    );
  }

  if (post.mediaType === 'audio' && !isInlineImage) {
    return (
      <div className="post-card__media post-card__media--audio">
        <audio src={mediaUrl || undefined} controls preload="metadata">
          Trình duyệt của bạn không hỗ trợ phát audio.
        </audio>
      </div>
    );
  }

  return (
    <img
      className="post-card__media"
      src={mediaUrl || undefined}
      alt={altText}
      loading="lazy"
      decoding="async"
      width={1200}
      height={800}
    />
  );
}

/**
 * Accessible post card (WCAG 2.2 AA):
 *  - Like and Bookmark are semantic <button type="button"> toggles with aria-pressed.
 *  - The article is labelled by its author heading and the <time> carries a full timestamp.
 *  - Rendered with a stable `key={post._id}` by the feed list.
 */
export function PostCard({ post, viewerUid, bookmarked, onToggleLike, onToggleBookmark }: PostCardProps) {
  const authorHeadingId = useId();
  const liked = post.likes.includes(viewerUid);
  const likeCount = post.likes.length;
  const likeLabel = liked ? `Bỏ thích bài viết của ${post.authorName}` : `Thích bài viết của ${post.authorName}`;
  const bookmarkLabel = bookmarked
    ? `Bỏ lưu bài viết của ${post.authorName}`
    : `Lưu bài viết của ${post.authorName}`;

  return (
    <article className="post-card" aria-labelledby={authorHeadingId} data-post-id={post._id}>
      <header className="post-card__header">
        <span className="post-card__avatar" aria-hidden="true">
          {getInitials(post.authorName)}
        </span>
        <div className="post-card__byline">
          <h3 id={authorHeadingId} className="post-card__author">
            {post.authorName}
          </h3>
          <time className="post-card__time" dateTime={post.createdAt} title={formatFullDateTime(post.createdAt)}>
            {formatRelativeTime(post.createdAt)}
          </time>
        </div>
        <span className="post-card__tag" aria-label="Bài đăng thuộc chiến dịch">
          #JusticeForHimassTanVuu
        </span>
      </header>

      <div className="post-card__figure">
        <PostMedia post={post} />
        <span className="post-card__media-badge" aria-hidden="true">
          {post.mediaType === 'image' ? 'Ảnh' : post.mediaType === 'video' ? 'Video' : 'Audio'}
        </span>
      </div>

      <p className="post-card__caption">{renderCaption(post.caption)}</p>

      <footer className="post-card__actions">
        <button
          type="button"
          className={liked ? 'action-btn action-btn--like is-active' : 'action-btn action-btn--like'}
          aria-pressed={liked}
          aria-label={likeLabel}
          onClick={() => void onToggleLike(post._id)}
        >
          <HeartIcon filled={liked} />
          <span className="action-btn__text" aria-hidden="true">
            Thích
          </span>
          <span className="action-btn__count" aria-hidden="true">
            {formatCount(likeCount)}
          </span>
        </button>

        <button
          type="button"
          className={bookmarked ? 'action-btn action-btn--bookmark is-active' : 'action-btn action-btn--bookmark'}
          aria-pressed={bookmarked}
          aria-label={bookmarkLabel}
          onClick={() => onToggleBookmark(post._id)}
        >
          <BookmarkIcon filled={bookmarked} />
          <span className="action-btn__text" aria-hidden="true">
            {bookmarked ? 'Đã lưu' : 'Lưu'}
          </span>
        </button>
      </footer>
    </article>
  );
}
