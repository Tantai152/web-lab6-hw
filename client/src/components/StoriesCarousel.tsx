import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { Story } from '../schemas/post.schema';

interface StoriesCarouselProps {
  stories: Story[];
}

/**
 * Horizontal, keyboard-accessible incident Stories carousel.
 * Each story is a real <button type="button"> that opens an in-page dialog
 * (Escape closes, ArrowLeft/ArrowRight navigate, focus moves to the close button).
 */
export function StoriesCarousel({ stories }: StoriesCarouselProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const sectionHeadingId = useId();
  const dialogTitleId = useId();
  const dialogSummaryId = useId();
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const triggerRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const isOpen = activeIndex !== null;
  const activeStory = activeIndex !== null ? (stories[activeIndex] ?? null) : null;

  const close = useCallback(() => {
    setActiveIndex((current) => {
      if (current !== null) {
        // Return focus to the story chip that opened the dialog.
        window.setTimeout(() => triggerRefs.current[current]?.focus(), 0);
      }
      return null;
    });
  }, []);

  const showPrev = useCallback(() => {
    setActiveIndex((current) =>
      current === null || stories.length === 0
        ? current
        : (current - 1 + stories.length) % stories.length,
    );
  }, [stories.length]);

  const showNext = useCallback(() => {
    setActiveIndex((current) =>
      current === null || stories.length === 0 ? current : (current + 1) % stories.length,
    );
  }, [stories.length]);

  // Focus management + scroll lock while the story dialog is open.
  useEffect(() => {
    if (!isOpen) return;
    closeButtonRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen]);

  // Keyboard navigation while open (Escape / arrows).
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        showPrev();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        showNext();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, close, showPrev, showNext]);

  if (stories.length === 0) return null;

  return (
    <section className="stories" aria-labelledby={sectionHeadingId}>
      <div className="section-heading">
        <div>
          <p className="eyebrow">Câu chuyện từ chiến dịch</p>
          <h2 id={sectionHeadingId} className="section-title">
            Stories nổi bật
          </h2>
        </div>
        <p className="section-hint" aria-hidden="true">
          Kéo ngang để xem thêm →
        </p>
      </div>

      <ul className="stories__track" aria-label={`${stories.length} câu chuyện đang diễn ra`}>
        {stories.map((story, index) => (
          <li key={story._id} className="stories__item">
            <button
              type="button"
              className="story-chip"
              ref={(node) => {
                triggerRefs.current[index] = node;
              }}
              onClick={() => setActiveIndex(index)}
              aria-haspopup="dialog"
              aria-label={`Mở câu chuyện: ${story.title} — ${story.location}, ${story.dateLabel}`}
            >
              <span className="story-chip__ring" style={{ ['--story-accent' as string]: story.accent }}>
                <img
                  className="story-chip__img"
                  src={story.coverUrl || undefined}
                  alt=""
                  width={96}
                  height={96}
                  loading="lazy"
                  decoding="async"
                />
              </span>
              <span className="story-chip__title">{story.title}</span>
              <span className="story-chip__meta">{story.dateLabel}</span>
            </button>
          </li>
        ))}
      </ul>

      {isOpen && activeStory ? (
        <div
          className="story-dialog__backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) close();
          }}
        >
          <div
            className="story-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby={dialogTitleId}
            aria-describedby={dialogSummaryId}
            style={{ ['--story-accent' as string]: activeStory.accent }}
          >
            <div className="story-dialog__media">
              <img
                className="story-dialog__img"
                src={activeStory.coverUrl || undefined}
                alt={`Ảnh minh họa cho câu chuyện: ${activeStory.title}`}
              />
              <div className="story-dialog__progress" aria-hidden="true">
                {stories.map((story, index) => (
                  <span
                    key={story._id}
                    className={
                      index === activeIndex
                        ? 'story-dialog__dot story-dialog__dot--active'
                        : 'story-dialog__dot'
                    }
                  />
                ))}
              </div>
            </div>

            <div className="story-dialog__body">
              <p className="story-dialog__kicker">
                {activeStory.location} · {activeStory.dateLabel}
              </p>
              <h3 id={dialogTitleId} className="story-dialog__title">
                {activeStory.title}
              </h3>
              <p id={dialogSummaryId} className="story-dialog__summary">
                {activeStory.summary}
              </p>

              <div className="story-dialog__controls">
                <button type="button" className="btn btn--ghost" onClick={showPrev} aria-label="Câu chuyện trước">
                  ← Trước
                </button>
                <span className="story-dialog__counter" aria-live="polite">
                  {(activeIndex ?? 0) + 1} / {stories.length}
                </span>
                <button type="button" className="btn btn--ghost" onClick={showNext} aria-label="Câu chuyện tiếp theo">
                  Tiếp →
                </button>
              </div>
            </div>

            <button
              type="button"
              ref={closeButtonRef}
              className="story-dialog__close"
              onClick={close}
              aria-label="Đóng câu chuyện"
            >
              <span aria-hidden="true">✕</span>
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
