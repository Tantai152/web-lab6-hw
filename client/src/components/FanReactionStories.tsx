import { FAN_REACTIONS, SENTIMENT_LABELS, type FanReaction } from "../data/matchData";

export interface FanReactionStoriesProps {
  stories?: readonly FanReaction[];
}

const TIME_FORMATTER = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : TIME_FORMATTER.format(date);
}

const LIKES_FORMATTER = new Intl.NumberFormat("vi-VN");

export function FanReactionStories({ stories = FAN_REACTIONS }: FanReactionStoriesProps) {
  return (
    <section className="panel stories-panel" aria-labelledby="stories-heading">
      <p className="eyebrow">Post-match fan reactions</p>
      <h2 id="stories-heading">Phản ứng của người hâm mộ sau trận thua 1–4</h2>
      <p className="helper-text">
        {stories.length} câu chuyện tiêu biểu từ các khán đài và diễn đàn, tổng hợp ngoại tuyến (dữ liệu mô phỏng).
      </p>

      {stories.length === 0 ? (
        <p className="empty-state">Chưa có phản ứng nào được ghi nhận.</p>
      ) : (
        <ul className="story-grid">
          {stories.map((story) => (
            <li key={story.id}>
              <article
                className={`story-card story-card--${story.sentiment}`}
                aria-labelledby={`${story.id}-headline`}
                data-testid="fan-story"
              >
                <header className="story-card__header">
                  <div className="story-author">
                    <span className="avatar" aria-hidden="true">
                      {story.author.trim().charAt(0).toUpperCase()}
                    </span>
                    <div>
                      <p className="story-author__name">{story.author}</p>
                      <p className="story-author__meta">
                        {story.handle} · {story.stand}
                      </p>
                    </div>
                  </div>
                  <span className={`sentiment-badge sentiment-badge--${story.sentiment}`}>
                    {SENTIMENT_LABELS[story.sentiment]}
                  </span>
                </header>

                <h3 id={`${story.id}-headline`} className="story-card__headline">
                  {story.headline}
                </h3>
                <p className="story-card__body">{story.body}</p>

                <footer className="story-card__footer">
                  <span>
                    <time dateTime={story.timestamp}>{formatTimestamp(story.timestamp)}</time> · {story.source}
                  </span>
                  <span className="story-likes" aria-label={`${story.likes} lượt thích`}>
                    ♥ {LIKES_FORMATTER.format(story.likes)}
                  </span>
                </footer>

                <ul className="tag-list" aria-label="Thẻ liên quan">
                  {story.tags.map((tag) => (
                    <li key={tag} className="tag">
                      {tag}
                    </li>
                  ))}
                </ul>
              </article>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
