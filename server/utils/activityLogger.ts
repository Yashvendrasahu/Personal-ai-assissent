import { ActivityLogModel, type IActivityLog } from '../models/ActivityLog.ts';

export async function logActivity(params: {
  userId: string;
  eventType: IActivityLog['eventType'];
  summary: string;
  toolName?: string;
  status?: IActivityLog['status'];
  responseTimeMs?: number;
}): Promise<void> {
  try {
    await ActivityLogModel.create({
      userId: params.userId,
      eventType: params.eventType,
      summary: params.summary.slice(0, 400),
      toolName: params.toolName,
      status: params.status ?? 'success',
      responseTimeMs: params.responseTimeMs,
    });
  } catch (err) {
    console.error(
      '[ActivityLog] Failed to record activity:',
      err instanceof Error ? err.message : 'Unknown error'
    );
  }
}
