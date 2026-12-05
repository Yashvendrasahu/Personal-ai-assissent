import mongoose, { Schema, Document } from 'mongoose';

export interface IUserPreferences {
  theme: 'dark' | 'light';
  language: 'en' | 'hi';
  voiceEnabled: boolean;
  autoSpeak: boolean;
  voiceRate: number;
  assistantPersona: 'concise' | 'balanced' | 'detailed';
}

export interface IUser extends Document {
  _id: mongoose.Types.ObjectId;
  name: string;
  email: string;
  passwordHash?: string;
  oauthIdentity?: {
    provider: 'google';
    providerUserId: string;
    email: string;
    picture?: string;
  };
  preferences: IUserPreferences;
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUser>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 100,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },
    passwordHash: {
      type: String,
      required: false,
      select: false,
    },
    oauthIdentity: {
      provider: { type: String, enum: ['google'] },
      providerUserId: { type: String },
      email: { type: String },
      picture: { type: String },
    },
    preferences: {
      theme: { type: String, enum: ['dark', 'light'], default: 'dark' },
      language: { type: String, enum: ['en', 'hi'], default: 'en' },
      voiceEnabled: { type: Boolean, default: true },
      autoSpeak: { type: Boolean, default: false },
      voiceRate: { type: Number, default: 1.0, min: 0.6, max: 1.6 },
      assistantPersona: {
        type: String,
        enum: ['concise', 'balanced', 'detailed'],
        default: 'balanced',
      },
    },
  },
  {
    timestamps: true,
  }
);

UserSchema.index({ 'oauthIdentity.providerUserId': 1 }, { sparse: true });

export const UserModel = mongoose.models.User || mongoose.model<IUser>('User', UserSchema);
