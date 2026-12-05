export interface CalendarEventInput {
  summary: string;
  description?: string;
  location?: string;
  startIso: string;
  endIso: string;
  attendees?: string[];
}

export interface GmailComposeInput {
  to: string;
  subject: string;
  body: string;
}

function buildMimeEmail(input: GmailComposeInput): string {
  // Strip CR/LF from headers to prevent email header injection
  const safeTo = input.to.replace(/[\r\n]/g, '').trim();
  const safeSubject = input.subject.replace(/[\r\n]/g, '').trim();
  const mime = [
    `To: ${safeTo}`,
    `Subject: =?UTF-8?B?${Buffer.from(safeSubject, 'utf-8').toString('base64')}?=`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    '',
    input.body,
  ].join('\r\n');

  return Buffer.from(mime, 'utf-8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export async function listGoogleCalendarEvents(accessToken: string, maxResults = 10) {
  const timeMin = new Date().toISOString();
  const params = new URLSearchParams({
    timeMin,
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: String(Math.min(25, Math.max(1, maxResults))),
  });

  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?${params.toString()}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Calendar request failed (${res.status}): ${errText.slice(0, 180)}`);
  }

  const data = (await res.json()) as {
    items?: Array<{
      id: string;
      summary?: string;
      description?: string;
      location?: string;
      htmlLink?: string;
      start?: { dateTime?: string; date?: string };
      end?: { dateTime?: string; date?: string };
    }>;
  };

  return (data.items || []).map((ev) => ({
    id: ev.id,
    summary: ev.summary || '(Untitled Event)',
    description: ev.description || '',
    location: ev.location || '',
    start: ev.start?.dateTime || ev.start?.date || '',
    end: ev.end?.dateTime || ev.end?.date || '',
    htmlLink: ev.htmlLink || '',
  }));
}

export async function createGoogleCalendarEvent(
  accessToken: string,
  input: CalendarEventInput
) {
  const payload: Record<string, unknown> = {
    summary: input.summary,
    description: input.description || '',
    location: input.location || '',
    start: { dateTime: input.startIso },
    end: { dateTime: input.endIso },
  };

  if (input.attendees && input.attendees.length > 0) {
    payload.attendees = input.attendees.map((email) => ({ email }));
  }

  const res = await fetch(
    'https://www.googleapis.com/calendar/v3/calendars/primary/events',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Calendar event creation failed (${res.status}): ${errText.slice(0, 180)}`);
  }

  const created = (await res.json()) as {
    id: string;
    summary?: string;
    htmlLink?: string;
    start?: { dateTime?: string };
  };

  return {
    id: created.id,
    summary: created.summary || input.summary,
    start: created.start?.dateTime || input.startIso,
    htmlLink: created.htmlLink || '',
  };
}

export async function createGmailDraft(accessToken: string, input: GmailComposeInput) {
  const raw = buildMimeEmail(input);
  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/drafts', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ message: { raw } }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gmail draft creation failed (${res.status}): ${errText.slice(0, 180)}`);
  }

  const draft = (await res.json()) as { id: string; message?: { id?: string } };
  return {
    draftId: draft.id,
    messageId: draft.message?.id || '',
    to: input.to,
    subject: input.subject,
  };
}

export async function sendGmailMessage(accessToken: string, input: GmailComposeInput) {
  const raw = buildMimeEmail(input);
  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Sending email failed (${res.status}): ${errText.slice(0, 180)}`);
  }

  const sent = (await res.json()) as { id: string; threadId?: string };
  return {
    messageId: sent.id,
    threadId: sent.threadId || '',
    to: input.to,
    subject: input.subject,
  };
}

export async function listGoogleDriveFiles(
  accessToken: string,
  query = '',
  pageSize = 15
) {
  const safeQuery = query.replace(/'/g, "\\'").trim();
  const qParts = ['trashed = false'];
  if (safeQuery) {
    qParts.push(`name contains '${safeQuery}'`);
  }

  const params = new URLSearchParams({
    pageSize: String(Math.min(30, Math.max(1, pageSize))),
    fields: 'files(id,name,mimeType,modifiedTime,size,webViewLink)',
    orderBy: 'modifiedTime desc',
    q: qParts.join(' and '),
  });

  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Google Drive listing failed (${res.status}): ${errText.slice(0, 180)}`);
  }

  const data = (await res.json()) as {
    files?: Array<{
      id: string;
      name: string;
      mimeType: string;
      modifiedTime?: string;
      size?: string;
      webViewLink?: string;
    }>;
  };

  return data.files || [];
}

export async function readGoogleDriveFileContent(accessToken: string, fileId: string) {
  if (!/^[a-zA-Z0-9_-]{8,120}$/.test(fileId)) {
    throw new Error('Invalid Google Drive file identifier.');
  }

  const metaRes = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType,modifiedTime,webViewLink`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );

  if (!metaRes.ok) {
    throw new Error(`Unable to read Drive file metadata (${metaRes.status}).`);
  }

  const meta = (await metaRes.json()) as {
    id: string;
    name: string;
    mimeType: string;
    modifiedTime?: string;
    webViewLink?: string;
  };

  let textContent = '';

  if (meta.mimeType === 'application/vnd.google-apps.document') {
    const exp = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/export?mimeType=text/plain`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!exp.ok) throw new Error('Unable to export Google Doc text.');
    textContent = await exp.text();
  } else if (meta.mimeType === 'application/vnd.google-apps.spreadsheet') {
    const exp = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/export?mimeType=text/csv`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!exp.ok) throw new Error('Unable to export Google Sheet CSV.');
    textContent = await exp.text();
  } else if (
    meta.mimeType.startsWith('text/') ||
    meta.mimeType === 'application/json' ||
    meta.mimeType === 'application/xml'
  ) {
    const dl = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!dl.ok) throw new Error('Unable to download Drive text file.');
    textContent = await dl.text();
  } else {
    throw new Error(
      `File "${meta.name}" has type ${meta.mimeType}. Supported direct Drive reading includes Google Docs, Sheets, and plain text/JSON files.`
    );
  }

  return {
    id: meta.id,
    name: meta.name,
    mimeType: meta.mimeType,
    webViewLink: meta.webViewLink || '',
    content: textContent.slice(0, 24000),
    truncated: textContent.length > 24000,
  };
}
