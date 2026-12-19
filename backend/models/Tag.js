import mongoose from 'mongoose';

const tagSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Tag name is required'],
      trim: true,
      minlength: [1, 'Tag name cannot be empty'],
      maxlength: [40, 'Tag name cannot exceed 40 characters'],
    },
    nameNormalized: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    color: {
      type: String,
      enum: ['indigo', 'emerald', 'amber', 'rose', 'sky', 'violet', 'slate'],
      default: 'indigo',
    },
  },
  {
    timestamps: true,
  }
);

tagSchema.index({ user: 1, nameNormalized: 1 }, { unique: true });

const Tag = mongoose.model('Tag', tagSchema);
export default Tag;
