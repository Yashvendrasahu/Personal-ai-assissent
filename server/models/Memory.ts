import mongoose, { Schema, Document } from 'mongoose';

export type MemoryType = 'preference' | 'fact' | 'goal' | 'study' | 'context';

export interface IMemory extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  memoryType: MemoryType;
  content: string;
  importance: number;
  createdAt: Date;
  updatedAt: Date;
}

const MemorySchema = new Schema<IMemory>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    memoryType: {
      type: String,
      enum: ['preference', 'fact', 'goal', 'study', 'context'],
      default: 'preference',
    },
    content: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 600,
    },
    importance: {
      type: Number,
      min: 1,
      max: 5,
      default: 3,
    },
  },
  {
    timestamps: true,
  }
);

MemorySchema.index({ userId: 1, importance: -1, updatedAt: -1 });

export const MemoryModel =
  mongoose.models.Memory || mongoose.model<IMemory>('Memory', MemorySchema);
