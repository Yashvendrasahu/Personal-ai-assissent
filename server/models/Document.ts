import mongoose, { Schema, Document } from 'mongoose';

export interface IDocumentRecord extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  originalName: string;
  fileType: 'pdf' | 'txt' | 'docx';
  fileSize: number;
  storageReference: string;
  extractedText: string;
  summary: string;
  wordCount: number;
  uploadedAt: Date;
}

const DocumentSchema = new Schema<IDocumentRecord>({
  userId: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true,
  },
  originalName: {
    type: String,
    required: true,
    trim: true,
    maxlength: 255,
  },
  fileType: {
    type: String,
    enum: ['pdf', 'txt', 'docx'],
    required: true,
  },
  fileSize: {
    type: Number,
    required: true,
    min: 0,
  },
  storageReference: {
    type: String,
    required: true,
  },
  extractedText: {
    type: String,
    default: '',
    maxlength: 250000,
  },
  summary: {
    type: String,
    default: '',
    maxlength: 8000,
  },
  wordCount: {
    type: Number,
    default: 0,
  },
  uploadedAt: {
    type: Date,
    default: Date.now,
  },
});

DocumentSchema.index({ userId: 1, uploadedAt: -1 });
DocumentSchema.index({ userId: 1, originalName: 'text' });

export const DocumentModel =
  mongoose.models.DocumentRecord ||
  mongoose.model<IDocumentRecord>('DocumentRecord', DocumentSchema, 'documents');
