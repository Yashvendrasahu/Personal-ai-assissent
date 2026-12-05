import mongoose, { Schema, Document } from 'mongoose';

export interface IToolActionRecord {
  toolName: string;
  label: string;
  status: 'completed' | 'error' | 'pending_confirmation' | 'cancelled';
  summary: string;
  data?: Record<string, unknown>;
}

export interface IGroundingSource {
  title: string;
  uri: string;
}

export interface IMessage {
  _id?: mongoose.Types.ObjectId;
  role: 'user' | 'assistant';
  content: string;
  toolActions?: IToolActionRecord[];
  groundingSources?: IGroundingSource[];
  responseTimeMs?: number;
  createdAt: Date;
}

export interface IConversation extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  title: string;
  messages: IMessage[];
  createdAt: Date;
  updatedAt: Date;
}

const ToolActionSchema = new Schema<IToolActionRecord>(
  {
    toolName: { type: String, required: true },
    label: { type: String, required: true },
    status: {
      type: String,
      enum: ['completed', 'error', 'pending_confirmation', 'cancelled'],
      required: true,
    },
    summary: { type: String, required: true },
    data: { type: Schema.Types.Mixed },
  },
  { _id: false }
);

const GroundingSourceSchema = new Schema<IGroundingSource>(
  {
    title: { type: String, required: true },
    uri: { type: String, required: true },
  },
  { _id: false }
);

const MessageSchema = new Schema<IMessage>({
  role: { type: String, enum: ['user', 'assistant'], required: true },
  content: { type: String, required: true, maxlength: 32000 },
  toolActions: { type: [ToolActionSchema], default: [] },
  groundingSources: { type: [GroundingSourceSchema], default: [] },
  responseTimeMs: { type: Number },
  createdAt: { type: Date, default: Date.now },
});

const ConversationSchema = new Schema<IConversation>(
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
      maxlength: 140,
      default: 'New Conversation',
    },
    messages: {
      type: [MessageSchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

ConversationSchema.index({ userId: 1, updatedAt: -1 });
ConversationSchema.index({ userId: 1, title: 'text' });

export const ConversationModel =
  mongoose.models.Conversation ||
  mongoose.model<IConversation>('Conversation', ConversationSchema);
