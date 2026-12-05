import mongoose, { Schema, Document } from 'mongoose';

export type SensitiveActionType =
  | 'send_email'
  | 'create_gmail_draft'
  | 'create_calendar_event'
  | 'save_memory'
  | 'delete_document'
  | 'delete_memory';

export interface IPendingAction extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  conversationId?: mongoose.Types.ObjectId;
  actionType: SensitiveActionType;
  title: string;
  description: string;
  payload: Record<string, unknown>;
  status: 'pending' | 'approved' | 'rejected' | 'executed' | 'failed';
  resultSummary?: string;
  expiresAt: Date;
  createdAt: Date;
}

const PendingActionSchema = new Schema<IPendingAction>({
  userId: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true,
  },
  conversationId: {
    type: Schema.Types.ObjectId,
    ref: 'Conversation',
  },
  actionType: {
    type: String,
    enum: [
      'send_email',
      'create_gmail_draft',
      'create_calendar_event',
      'save_memory',
      'delete_document',
      'delete_memory',
    ],
    required: true,
  },
  title: { type: String, required: true, maxlength: 180 },
  description: { type: String, required: true, maxlength: 800 },
  payload: { type: Schema.Types.Mixed, required: true },
  status: {
    type: String,
    enum: ['pending', 'approved', 'rejected', 'executed', 'failed'],
    default: 'pending',
  },
  resultSummary: { type: String, maxlength: 500 },
  expiresAt: {
    type: Date,
    default: () => new Date(Date.now() + 15 * 60 * 1000),
  },
  createdAt: { type: Date, default: Date.now },
});

PendingActionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
PendingActionSchema.index({ userId: 1, status: 1, createdAt: -1 });

export const PendingActionModel =
  mongoose.models.PendingAction ||
  mongoose.model<IPendingAction>('PendingAction', PendingActionSchema, 'pending_actions');
