import mongoose, { Schema, Document } from 'mongoose';

export interface IActivityLog extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  eventType:
    | 'chat_message'
    | 'tool_execution'
    | 'document_upload'
    | 'task_update'
    | 'reminder_update'
    | 'memory_update'
    | 'workspace_action';
  summary: string;
  toolName?: string;
  status: 'success' | 'error' | 'pending_confirmation';
  responseTimeMs?: number;
  createdAt: Date;
}

const ActivityLogSchema = new Schema<IActivityLog>({
  userId: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true,
  },
  eventType: {
    type: String,
    enum: [
      'chat_message',
      'tool_execution',
      'document_upload',
      'task_update',
      'reminder_update',
      'memory_update',
      'workspace_action',
    ],
    required: true,
  },
  summary: {
    type: String,
    required: true,
    maxlength: 400,
  },
  toolName: {
    type: String,
    maxlength: 80,
  },
  status: {
    type: String,
    enum: ['success', 'error', 'pending_confirmation'],
    default: 'success',
  },
  responseTimeMs: {
    type: Number,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

ActivityLogSchema.index({ userId: 1, createdAt: -1 });

export const ActivityLogModel =
  mongoose.models.ActivityLog ||
  mongoose.model<IActivityLog>('ActivityLog', ActivityLogSchema, 'activity_logs');
