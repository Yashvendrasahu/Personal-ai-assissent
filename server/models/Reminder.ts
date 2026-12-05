import mongoose, { Schema, Document } from 'mongoose';

export interface IReminder extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  title: string;
  notes: string;
  scheduledAt: Date;
  status: 'pending' | 'completed' | 'dismissed';
  notificationSettings: {
    inApp: boolean;
    sound: boolean;
  };
  createdAt: Date;
  updatedAt: Date;
}

const ReminderSchema = new Schema<IReminder>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 200,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    scheduledAt: {
      type: Date,
      required: true,
    },
    status: {
      type: String,
      enum: ['pending', 'completed', 'dismissed'],
      default: 'pending',
    },
    notificationSettings: {
      inApp: { type: Boolean, default: true },
      sound: { type: Boolean, default: true },
    },
  },
  {
    timestamps: true,
  }
);

ReminderSchema.index({ userId: 1, status: 1, scheduledAt: 1 });

export const ReminderModel =
  mongoose.models.Reminder || mongoose.model<IReminder>('Reminder', ReminderSchema);
