import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

export const postSchema = new Schema(
  {
    authorUid: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    authorName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    mediaUrl: {
      type: String,
      required: true,
      trim: true,
    },
    mediaType: {
      type: String,
      enum: ['image', 'video', 'audio'],
      default: 'image',
    },
    caption: {
      type: String,
      required: true,
      trim: true,
      maxlength: 280,
    },
    likes: {
      type: [String],
      default: [],
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

// Feed is always sorted newest-first.
postSchema.index({ createdAt: -1 });

export type Post = InferSchemaType<typeof postSchema>;
export type PostDocument = HydratedDocument<Post>;

export const PostModel = model('Post', postSchema);
