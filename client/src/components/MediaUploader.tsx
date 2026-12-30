import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import type { UploadState } from '../hooks/useMediaFeed';
import {
  ALLOWED_UPLOAD_TYPES,
  MAX_CAPTION_LENGTH,
  MAX_UPLOAD_BYTES,
  uploadFileSchema,
  type Post,
} from '../schemas/post.schema';

interface MediaUploaderProps {
  upload: UploadState;
  onSubmit: (file: File, caption: string) => Promise<Post | null>;
  onReset: () => void;
}

const ACCEPT_ATTR = ALLOWED_UPLOAD_TYPES.join(',');

function formatMegabytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toLocaleString('vi-VN', { maximumFractionDigits: 0 })} KB`;
  }
  return `${(bytes / (1024 * 1024)).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} MB`;
}

/**
 * Native browser FormData uploader:
 *  - File + caption are validated with Zod before anything is sent.
 *  - Preview uses `src={previewUrl || undefined}` (never an empty src string).
 *  - Progress bar exposes ARIA progressbar semantics and reflects the hook's 0–100% progress.
 */
export function MediaUploader({ upload, onSubmit, onReset }: MediaUploaderProps) {
  const fileInputId = useId();
  const captionId = useId();
  const captionHintId = useId();
  const errorId = useId();
  const progressLabelId = useId();

  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [caption, setCaption] = useState('');
  const [clientError, setClientError] = useState<string | null>(null);
  const previewUrlRef = useRef<string>('');

  const isBusy =
    upload.phase === 'validating' ||
    upload.phase === 'signing' ||
    upload.phase === 'uploading' ||
    upload.phase === 'saving';

  // Revoke the last object URL when the component unmounts.
  useEffect(() => {
    return () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    };
  }, []);

  const replacePreview = (nextFile: File | null) => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = '';
    }
    if (nextFile) {
      const objectUrl = URL.createObjectURL(nextFile);
      previewUrlRef.current = objectUrl;
      setPreviewUrl(objectUrl);
    } else {
      setPreviewUrl('');
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const nextFile = event.target.files?.[0] ?? null;

    if (!nextFile) {
      setFile(null);
      replacePreview(null);
      setClientError(null);
      return;
    }

    const parsed = uploadFileSchema.safeParse(nextFile);
    if (!parsed.success) {
      setFile(null);
      replacePreview(null);
      setClientError(parsed.error.issues[0]?.message ?? 'Tệp không hợp lệ.');
      return;
    }

    setClientError(null);
    setFile(nextFile);
    replacePreview(nextFile);
    onReset();
  };

  const handleCaptionChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    setCaption(event.target.value);
    if (clientError) setClientError(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isBusy) return;

    if (!file) {
      setClientError('Hãy chọn một tệp ảnh, video hoặc audio trước khi đăng.');
      return;
    }
    if (caption.trim().length === 0) {
      setClientError('Hãy viết lời chú thích ngắn cho bài đăng.');
      return;
    }

    setClientError(null);
    const created = await onSubmit(file, caption);

    if (created) {
      // Success: clear the form for the next post.
      setFile(null);
      setCaption('');
      replacePreview(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const fileInputRef = useRef<HTMLInputElement>(null);
  const shownError = clientError ?? upload.error;
  const previewIsImage = file?.type.startsWith('image/') ?? false;
  const previewIsVideo = file?.type.startsWith('video/') ?? false;
  const previewIsAudio = file?.type.startsWith('audio/') ?? false;

  return (
    <section className="panel uploader" aria-labelledby={`${captionId}-heading`}>
      <div className="panel__heading">
        <p className="eyebrow">Tải lên an toàn</p>
        <h2 id={`${captionId}-heading`} className="panel__title">
          Chia sẻ bằng chứng / lời nhắn
        </h2>
      </div>

      <form className="uploader__form" onSubmit={(event) => void handleSubmit(event)} noValidate>
        <div className="field">
          <label htmlFor={fileInputId} className="field__label">
            Tệp media <span className="field__optional">(tối đa {formatMegabytes(MAX_UPLOAD_BYTES)})</span>
          </label>
          <input
            ref={fileInputRef}
            id={fileInputId}
            className="field__file"
            type="file"
            accept={ACCEPT_ATTR}
            onChange={handleFileChange}
            aria-describedby={shownError ? errorId : undefined}
            aria-invalid={shownError ? true : undefined}
            disabled={isBusy}
          />
          <p className="field__hint">JPG, PNG, WEBP, GIF · MP4, WEBM · MP3, MP4, WEBM</p>
        </div>

        <div className="uploader__preview" aria-live="polite">
          {file && previewUrl ? (
            <>
              {previewIsImage ? (
                <img className="uploader__preview-media" src={previewUrl || undefined} alt={`Xem trước ${file.name}`} />
              ) : null}
              {previewIsVideo ? (
                <video
                  className="uploader__preview-media"
                  src={previewUrl || undefined}
                  controls
                  muted
                  playsInline
                  aria-label={`Xem trước video ${file.name}`}
                />
              ) : null}
              {previewIsAudio ? (
                <audio
                  className="uploader__preview-audio"
                  src={previewUrl || undefined}
                  controls
                  aria-label={`Nghe thử ${file.name}`}
                />
              ) : null}
              <p className="uploader__file-meta">
                <span className="uploader__file-name">{file.name}</span>
                <span>{formatMegabytes(file.size)}</span>
              </p>
            </>
          ) : (
            <p className="uploader__preview-empty">
              Chưa chọn tệp. Ảnh xem trước sẽ xuất hiện ở đây trước khi bạn đăng.
            </p>
          )}
        </div>

        <div className="field">
          <div className="field__label-row">
            <label htmlFor={captionId} className="field__label">
              Lời chú thích
            </label>
            <span className="field__counter" aria-hidden="true">
              {caption.length}/{MAX_CAPTION_LENGTH}
            </span>
          </div>
          <textarea
            id={captionId}
            className="field__textarea"
            value={caption}
            onChange={handleCaptionChange}
            rows={3}
            maxLength={MAX_CAPTION_LENGTH}
            placeholder="Kể câu chuyện của bạn… #JusticeForHimassTanVuu"
            aria-describedby={shownError ? `${captionHintId} ${errorId}` : captionHintId}
            aria-invalid={shownError ? true : undefined}
            disabled={isBusy}
          />
          <p id={captionHintId} className="field__hint">
            Tối đa {MAX_CAPTION_LENGTH} ký tự. Chỉ đăng thông tin bạn có thể kiểm chứng.
          </p>
        </div>

        {shownError ? (
          <p id={errorId} className="form-error" role="alert">
            {shownError}
          </p>
        ) : null}

        <div
          className="progress"
          role="progressbar"
          aria-labelledby={progressLabelId}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={upload.progress}
          aria-valuetext={`${upload.progress}%`}
        >
          <div className="progress__head">
            <span id={progressLabelId} className="progress__label">
              Tiến trình tải lên
            </span>
            <span className="progress__value">{upload.progress}%</span>
          </div>
          <div className="progress__track">
            <div className="progress__bar" style={{ width: `${upload.progress}%` }} />
          </div>
          <p className="progress__message" aria-live="polite">
            {clientError ? 'Vui lòng sửa lỗi phía trên để tiếp tục.' : upload.message}
          </p>
        </div>

        <ol className="uploader__steps" aria-label="Quy trình tải lên ba bước">
          <li className={upload.phase === 'signing' || upload.phase === 'validating' ? 'is-active' : ''}>
            <span aria-hidden="true">1</span> Ký ngắn hạn
          </li>
          <li className={upload.phase === 'uploading' ? 'is-active' : ''}>
            <span aria-hidden="true">2</span> Tải FormData
          </li>
          <li className={upload.phase === 'saving' || upload.phase === 'done' ? 'is-active' : ''}>
            <span aria-hidden="true">3</span> Lưu bài đăng
          </li>
        </ol>

        <button type="submit" className="btn btn--primary btn--block" disabled={isBusy || !file || caption.trim().length === 0}>
          {isBusy ? 'Đang xử lý…' : 'Đăng bài'}
        </button>
      </form>
    </section>
  );
}
