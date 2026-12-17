"use client";

let csrfToken: string | null = null;

export function setCsrfToken(token: string | null) {
  csrfToken = token;
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(csrfToken ? { "x-csrf-token": csrfToken } : {}),
      ...init?.headers,
    },
    credentials: "include",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? res.statusText);
  return data as T;
}

export type TodoStatusWire = "TODO" | "IN_PROGRESS" | "ON_HOLD" | "DONE";

export const clientApi = {
  login: (email: string, password: string) =>
    api<{ csrfToken: string; user: { name: string; mustChangePassword?: boolean } }>(
      "/api/auth/login",
      {
        method: "POST",
        body: JSON.stringify({ email, password }),
      },
    ),
  me: () =>
    api<{
      csrfToken?: string;
      user: {
        name: string;
        email: string;
        mustChangePassword: boolean;
        role: "ADMIN" | "MEMBER" | "CHILD";
        credentialType: "PASSWORD" | "PIN";
        defaultNoteVisibility: "shared" | "private";
      };
    }>("/api/auth/me"),
  setDefaultNoteVisibility: (defaultNoteVisibility: "shared" | "private") =>
    api<{ defaultNoteVisibility: "shared" | "private" }>("/api/user/preferences", {
      method: "PATCH",
      body: JSON.stringify({ defaultNoteVisibility }),
    }),
  changePassword: (currentPassword: string, newPassword: string) =>
    api<{ ok: boolean }>("/api/auth/change-password", {
      method: "POST",
      body: JSON.stringify({ currentPassword, newPassword }),
    }),
  householdSettings: () =>
    api<{
      household: {
        name: string;
        timeZone: string;
        dailyPrintEnabled: boolean;
        dailyPrintTime: string;
        dailyPrintMode: "FAMILY" | "PER_PERSON";
        homeCidrs: string;
        homePublicIps: string;
        presenceStaleMinutes: number;
        weatherEnabled: boolean;
        weatherLat: number | null;
        weatherLon: number | null;
        weatherPlace: string | null;
        quoteEnabled: boolean;
        verseEnabled: boolean;
        verseBundle: "KJV" | "WEB";
        theme: "warm" | "slate" | "forest";
        setupCompleted: boolean;
      };
    }>("/api/household/settings"),
  patchHouseholdSettings: (body: {
    timeZone?: string;
    dailyPrintEnabled?: boolean;
    dailyPrintTime?: string;
    dailyPrintMode?: "FAMILY" | "PER_PERSON";
    homeCidrs?: string;
    homePublicIps?: string;
    presenceStaleMinutes?: number;
    weatherEnabled?: boolean;
    weatherLat?: number | null;
    weatherLon?: number | null;
    weatherPlace?: string | null;
    quoteEnabled?: boolean;
    verseEnabled?: boolean;
    verseBundle?: "KJV" | "WEB";
    theme?: "warm" | "slate" | "forest";
    setupCompleted?: boolean;
  }) =>
    api<{ household: Record<string, unknown> }>("/api/household/settings", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  inboundConfig: () =>
    api<{
      email: { enabled: boolean; allowlist: string } | null;
      sms: { enabled: boolean; allowlist: string } | null;
    }>("/api/inbound/config"),
  patchInboundConfig: (body: {
    channel: "email" | "sms";
    enabled: boolean;
    allowlist: string;
    rotateSecret?: boolean;
  }) =>
    api<{ rotatedSecret?: string }>("/api/inbound/config", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  apiTokens: () =>
    api<{
      tokens: { id: string; label: string; scopes: string; createdAt: string; lastUsedAt: string | null }[];
    }>("/api/integrations/tokens"),
  createApiToken: (body: { label: string; scopes: ("print_note" | "print_today" | "add_todo")[] }) =>
    api<{ token: { id: string; label: string; scopes: string }; plainToken: string }>(
      "/api/integrations/tokens",
      { method: "POST", body: JSON.stringify(body) },
    ),
  deleteApiToken: (id: string) =>
    api<{ ok: boolean }>(`/api/integrations/tokens/${id}`, { method: "DELETE" }),
  guestLinks: () =>
    api<{ links: { id: string; label: string; expiresAt: string; createdAt: string }[] }>(
      "/api/guest/links",
    ),
  createGuestLink: (body?: { label?: string; expiresInHours?: number }) =>
    api<{ link: { id: string; expiresAt: string }; plainToken: string }>("/api/guest/links", {
      method: "POST",
      body: JSON.stringify(body ?? {}),
    }),
  deleteGuestLink: (id: string) =>
    api<{ ok: boolean }>(`/api/guest/links/${id}`, { method: "DELETE" }),
  patchPrinter: (
    id: string,
    body: Partial<{
      name: string;
      role: "DEFAULT" | "KITCHEN" | "OFFICE";
      enabled: boolean;
      lowPaperThreshold: number | null;
    }>,
  ) =>
    api<{ printer: PrinterWire }>(`/api/printers/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  todos: () => api<{ lists: TodoListWire[] }>("/api/todos"),
  boardItems: (query?: {
    listId?: string;
    assigneeId?: string;
    visibility?: "SHARED" | "PRIVATE" | "all";
  }) => {
    const p = new URLSearchParams();
    if (query?.listId) p.set("listId", query.listId);
    if (query?.assigneeId) p.set("assigneeId", query.assigneeId);
    if (query?.visibility && query.visibility !== "all") p.set("visibility", query.visibility);
    const q = p.toString();
    return api<{ items: BoardItemWire[]; lists: BoardListWire[]; members: MemberWire[] }>(
      `/api/board/items${q ? `?${q}` : ""}`,
    );
  },
  inbox: (filter: "open" | "done" | "all") =>
    api<{ counts: InboxCountsWire; items: InboxItemWire[] }>(
      `/api/todos/items?filter=${filter}`,
    ),
  notesFeed: (q?: string) =>
    api<{ notes: NoteFeedWire[] }>(`/api/notes${q ? `?q=${encodeURIComponent(q)}` : ""}`),
  createList: (title: string) =>
    api<{ list: { id: string; title: string } }>("/api/todos", {
      method: "POST",
      body: JSON.stringify({ title }),
    }),
  createItem: (listId: string, title: string, dueAt?: string) =>
    api<{ item: TodoItemWire }>("/api/todos/items", {
      method: "POST",
      body: JSON.stringify({ listId, title, dueAt }),
    }),
  shopping: () =>
    api<{
      list: { id: string; title: string; kind: string };
      counts: { open: number; done: number };
      aisles: {
        aisle: string;
        items: { id: string; title: string; shoppingAisle: string; status: string }[];
      }[];
    }>("/api/shopping"),
  addShoppingItem: (body: { title: string; shoppingAisle?: string }) =>
    api<{ item: { id: string; title: string; shoppingAisle: string } }>("/api/shopping", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  shoppingVoiceAdd: (transcript: string) =>
    api<{ listId: string; items: { id: string; title: string; shoppingAisle: string | null }[] }>(
      "/api/shopping/voice",
      { method: "POST", body: JSON.stringify({ transcript }) },
    ),
  deleteItem: (id: string) => api<{ ok: boolean }>(`/api/todos/items/${id}`, { method: "DELETE" }),
  patchItem: (
    id: string,
    body: Partial<{
      title: string;
      status: TodoStatusWire;
      done: boolean;
      assigneeId: string | null;
    }>,
  ) =>
    api<{ item: TodoItemWire }>(`/api/todos/items/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  printers: () => api<{ printers: PrinterWire[] }>("/api/printers"),
  addPrinter: (body: {
    name: string;
    host: string;
    port: number;
    paperWidthMm: 58 | 80;
    columns?: number;
  }) =>
    api<{ printer: PrinterWire }>("/api/printers", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  printPreview: (body: Record<string, unknown>) =>
    api<{
      previewItems: PreviewItemWire[];
      receipt: unknown;
      columns: number;
    }>("/api/print/preview", { method: "POST", body: JSON.stringify(body) }),
  quickPrint: (body: {
    template: "love" | "thinking" | "reminder" | "hug";
    body: string;
    subtitle?: string;
    printerId?: string;
    enqueue?: boolean;
    receipt?: unknown;
  }) =>
    api<{
      jobId?: string;
      ephemeral: boolean;
      previewItems?: PreviewItemWire[];
      columns?: number;
      receipt?: unknown;
    }>("/api/print/quick", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  printEnqueue: (body: {
    label: string;
    receipt: unknown;
    printerId?: string;
    sourceNoteId?: string;
    sourceItemId?: string;
    sourceListId?: string;
  }) =>
    api<{ jobId: string }>("/api/print/enqueue", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  reprintJob: (jobId: string) =>
    api<{ jobId: string }>(`/api/print/jobs/${jobId}/reprint`, { method: "POST" }),
  createNote: (body: {
    template: "love" | "reminder" | "shopping";
    title?: string;
    body: string;
    qrPayload?: string;
    visibility?: "shared" | "private";
  }) =>
    api<{ note: { id: string; visibility: string }; qrPayload: string | null }>("/api/notes", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  printJobs: () => api<{ jobs: PrintJobWire[] }>("/api/print/jobs"),
  setChildPin: (id: string, pin: string | null) =>
    api<{ child: { id: string; name: string; hasPin: boolean } }>(`/api/kids/children/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ pin }),
    }),
  myChores: () =>
    api<{
      child: { id: string; name: string; points: number; streak: number } | null;
      chores: { id: string; title: string; points: number; done: boolean }[];
    }>("/api/kids/mine"),
  householdPeople: () => api<{ me: string; people: { id: string; name: string }[] }>("/api/household/people"),
  version: () => api<{ build: string }>("/api/version"),
  people: () => api<{ me: string; users: PersonWire[]; children: { id: string; name: string }[] }>("/api/admin/users"),
  addPerson: (body: {
    name: string;
    login: string;
    role: "ADMIN" | "MEMBER" | "CHILD";
    credential: "PASSWORD" | "PIN";
    pin?: string;
  }) =>
    api<{ user: PersonWire; temporaryPassword?: string; pin?: string }>("/api/admin/users", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updatePerson: (id: string, body: { name?: string; login?: string; role?: "ADMIN" | "MEMBER" | "CHILD"; childProfileId?: string | null }) =>
    api<{ user: PersonWire }>(`/api/admin/users/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  resetPersonPassword: (id: string, pin?: string) =>
    api<{ temporaryPassword?: string; pin?: string }>(`/api/admin/users/${id}/reset-password`, {
      method: "POST",
      body: JSON.stringify(pin ? { pin } : {}),
    }),
  removePerson: (id: string) => api<{ ok: boolean }>(`/api/admin/users/${id}`, { method: "DELETE" }),
  findPlace: (query: string) =>
    api<{ lat: number; lon: number; label: string }>("/api/household/geocode", {
      method: "POST",
      body: JSON.stringify({ query }),
    }),
  voiceCheck: () =>
    api<{ speech: VoiceCheckWire; ai: VoiceCheckWire }>("/api/diagnostics/voice", { method: "POST" }),
  voiceSettings: () =>
    api<VoiceSettingsWire>("/api/voice/settings"),
  saveVoiceSettings: (body: {
    transcribeUrl?: string;
    transcribeKey?: string;
    transcribeModel?: string;
    llmUrl?: string;
    llmKey?: string;
    llmModel?: string;
  }) => api<VoiceSettingsWire>("/api/voice/settings", { method: "PUT", body: JSON.stringify(body) }),
  voiceSummary: () =>
    api<{ speech: { configured: boolean; host: string; model: string }; ai: { configured: boolean; host: string; model: string } }>(
      "/api/diagnostics/voice",
    ),
  diagnostics: () => api<DiagnosticsWire>("/api/diagnostics"),
  checkPrinterConnection: (printerId: string) =>
    api<{ ok: boolean; ms: number; code?: string; message: string; hint?: string }>("/api/diagnostics/check", {
      method: "POST",
      body: JSON.stringify({ printerId }),
    }),
  deletePrinter: (id: string) =>
    api<{ ok: boolean; cancelledJobs: number }>(`/api/printers/${id}`, { method: "DELETE" }),
  cancelPrintJob: (id: string) =>
    api<{ ok: boolean }>(`/api/print/jobs/${id}/cancel`, { method: "POST" }),
  restartPrintJob: (id: string) =>
    api<{ ok: boolean }>(`/api/print/jobs/${id}/restart`, { method: "POST" }),
  restartHeldPrintJobs: () => api<{ restarted: number }>("/api/print/jobs/restart-held", { method: "POST" }),
  cancelAllPrintJobs: () =>
    api<{ cancelled: number }>("/api/print/jobs/cancel-all", { method: "POST" }),
  today: () =>
    api<{
      localDate: string;
      timeZone: string;
      googleCalendarEnabled: boolean;
      sources: CalendarSourceWire[];
      events: TodayEventWire[];
      todos: { id: string; title: string; status: TodoStatusWire; done: boolean; dueAt: string | null }[];
    }>("/api/today"),
  backups: () =>
    api<{
      supported: boolean;
      folder: string;
      enabled: boolean;
      everyHours: number;
      keep: number;
      encrypted: boolean;
      restorePending: boolean;
      backups: { name: string; bytes: number; createdAt: string; encrypted: boolean; kind: "scheduled" | "manual" | "before-restore" }[];
    }>("/api/backups"),
  backUpNow: () => api<{ backup: { name: string } }>("/api/backups", { method: "POST" }),
  restoreBackup: (name: string) =>
    api<{ staged: boolean; safetyBackup: string }>(`/api/backups/${encodeURIComponent(name)}/restore`, {
      method: "POST",
      body: JSON.stringify({ confirm: true }),
    }),
  setupChecklist: () =>
    api<{
      items: { id: string; done: boolean; title: string; href: string; hint: string; clientCheck?: boolean; optional?: boolean }[];
    }>("/api/setup/checklist"),
  upcomingEvents: () =>
    api<{
      timeZone: string;
      hasCalendars: boolean;
      days: { date: string; events: { id: string; title: string; timeLabel: string; allDay: boolean; location: string | null }[] }[];
    }>("/api/calendar/upcoming"),
  testCalendar: (id: string) =>
    api<{ ok: boolean; headline: string; lines: string[]; hint: string | null; upcoming: { title: string; when: string }[] }>(
      `/api/calendar/sources/${id}/test`,
      { method: "POST" },
    ),
  calendarSources: () => api<{ sources: CalendarSourceWire[]; googleCalendarEnabled?: boolean }>("/api/calendar/sources"),
  addIcsCalendar: (body: { label: string; url: string; visibility?: "SHARED" | "PRIVATE" }) =>
    api<{ source: CalendarSourceWire }>("/api/calendar/sources", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  hubSettings: () => api<HubSettingsResponse>("/api/hub/settings"),
  hubCams: () => api<{ cams: HubCamWire[] }>("/api/hub/cams"),
  testHubCam: (cameraId: string, cameraUrl: string) =>
    api<{ embedUrl: string; name: string }>("/api/hub/cams", { method: "POST", body: JSON.stringify({ cameraId, cameraUrl }) }),
  hubNest: () => api<{ nest: HubNestWire }>("/api/hub/nest"),
  patchHubNest: (body: { clientId?: string; clientSecret?: string; projectId?: string; cloudProjectId?: string }) =>
    api<{ nest: HubNestWire }>("/api/hub/nest", { method: "PATCH", body: JSON.stringify(body) }),
  hubNestSignInUrl: () => api<{ url: string }>("/api/hub/nest/connect", { method: "POST", body: "{}" }),
  finishHubNest: (pasted: string) => api<{ nest: HubNestWire }>("/api/hub/nest/finish", { method: "POST", body: JSON.stringify({ pasted }) }),
  disconnectHubNest: () => api<{ nest: HubNestWire }>("/api/hub/nest", { method: "DELETE" }),
  patchHubSettings: (
    body: Partial<Omit<HubSettingsWire, "wifiPasswordSet" | "securityCamPasswordSet">> & { wifiPassword?: string; securityCamPassword?: string },
  ) =>
    api<{
      settings: HubSettingsWire;
      driveCheck: { count: number; error: string | null } | null;
      schoolCheck?: { days: number; error: string | null } | null;
    }>("/api/hub/settings", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  reloadHubScreens: () => api<{ reloadVersion: number }>("/api/hub/reload", { method: "POST" }),
  addHubDisplay: (name: string) =>
    api<{ display: HubDisplayWire; token: string }>("/api/hub/displays", { method: "POST", body: JSON.stringify({ name }) }),
  claimHubScreen: (code: string, name: string, displayId?: string) =>
    api<{ display: { id: string; name: string } }>("/api/hub/pair/claim", { method: "POST", body: JSON.stringify({ code, name, displayId }) }),
  removeHubDisplay: (id: string) => api<{ ok: boolean }>(`/api/hub/displays/${id}`, { method: "DELETE" }),
  makeMainHubDisplay: (id: string, matchOthers: boolean) =>
    api<{ ok: boolean }>(`/api/hub/displays/${id}/main`, { method: "POST", body: JSON.stringify({ matchOthers }) }),
  updateHubDisplay: (id: string, body: { name?: string; overrides?: HubScreenOverrides }) =>
    api<{ display: HubDisplayWire }>(`/api/hub/displays/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  hubPhotos: () =>
    api<{ photos: { id: string; ref: string; width: number; height: number; createdAt: string }[] }>("/api/hub/photos"),
  removeHubPhoto: (id: string) => api<{ ok: boolean }>(`/api/hub/photos/${id}`, { method: "DELETE" }),
  googleCalendarsFor: (id: string) =>
    api<{ calendars: { id: string; name: string; color: string; added: boolean; primary: boolean }[] }>(
      `/api/calendar/sources/${id}/google-calendars`,
    ),
  addGoogleCalendar: (id: string, body: { calendarId: string; label: string; color?: string }) =>
    api<{ source: CalendarSourceWire }>(`/api/calendar/sources/${id}/google-calendars`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  patchCalendarSource: (
    id: string,
    body: { label?: string; visibility?: "SHARED" | "PRIVATE"; color?: string; showOnHub?: boolean; hubKind?: "" | "lunch" | "school" },
  ) =>
    api<{ source: CalendarSourceWire }>(`/api/calendar/sources/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteCalendarSource: (id: string) =>
    api<{ ok: boolean }>(`/api/calendar/sources/${id}`, { method: "DELETE" }),
  photoPrintPreview: (body: Record<string, unknown>) =>
    api<{
      columns: number;
      previewItems: PreviewItemWire[];
      receipt: unknown;
    }>("/api/print/photo/preview", { method: "POST", body: JSON.stringify(body) }),
  pushVapidKey: () => api<{ enabled: boolean; publicKey: string }>("/api/push/vapid-public-key"),
  pushSubscribe: (body: { endpoint: string; keys: { p256dh: string; auth: string } }) =>
    api<{ ok: boolean }>("/api/push/subscribe", { method: "POST", body: JSON.stringify(body) }),
  presenceHeartbeat: () => api<{ homeAway: string }>("/api/presence/heartbeat", { method: "POST" }),
  setPresenceManual: (manualHomeAway: "HOME" | "AWAY" | null, hours = 24) =>
    api<{ ok: boolean }>("/api/presence/heartbeat", {
      method: "PATCH",
      body: JSON.stringify({ manualHomeAway, hours }),
    }),
  deliverySettings: () =>
    api<{
      deliveryMode: "AUTO" | "PRINT_NOTIFY" | "PHONE_ONLY";
      partner: { id: string; name: string; email: string } | null;
      presence: { homeAway: string; manualHomeAway: string | null } | null;
    }>("/api/user/delivery"),
  patchDeliveryMode: (deliveryMode: "AUTO" | "PRINT_NOTIFY" | "PHONE_ONLY") =>
    api<{ deliveryMode: string }>("/api/user/delivery", {
      method: "PATCH",
      body: JSON.stringify({ deliveryMode }),
    }),
  kidsChildren: () =>
    api<{
      children: {
        id: string;
        name: string;
        points: number;
        streak: number;
        hasPin: boolean;
        chores: { id: string; title: string; points: number; days: number[]; doneToday: boolean }[];
      }[];
    }>("/api/kids/children"),
  createChild: (body: { name: string; pin?: string }) =>
    api<{ child: unknown }>("/api/kids/children", { method: "POST", body: JSON.stringify(body) }),
  updateChore: (id: string, body: { title?: string; points?: number; days?: number[] }) =>
    api<{ chore: unknown }>(`/api/kids/chores/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteChore: (id: string) => api<{ ok: boolean }>(`/api/kids/chores/${id}`, { method: "DELETE" }),
  rewards: () =>
    api<{
      rewards: { id: string; title: string; cost: number }[];
      recent: { id: string; title: string; cost: number; childName: string; createdAt: string }[];
    }>("/api/kids/rewards"),
  createReward: (body: { title: string; cost: number }) =>
    api<{ reward: { id: string } }>("/api/kids/rewards", { method: "POST", body: JSON.stringify(body) }),
  deleteReward: (id: string) => api<{ ok: boolean }>(`/api/kids/rewards/${id}`, { method: "DELETE" }),
  redeemReward: (id: string, childId: string) =>
    api<{ ok: boolean; pointsLeft: number }>(`/api/kids/rewards/${id}/redeem`, { method: "POST", body: JSON.stringify({ childId }) }),
  createChore: (body: { childId: string; title: string; points?: number; days?: number[] }) =>
    api<{ chore: unknown }>("/api/kids/chores", { method: "POST", body: JSON.stringify(body) }),
  completeChore: (choreId: string, pin?: string) =>
    api<{ ok: boolean; pointsEarned: number }>(`/api/kids/chores/${choreId}/complete`, {
      method: "POST",
      body: JSON.stringify(pin ? { pin } : {}),
    }),
  printChildChores: (childId: string) =>
    api<{ jobId: string }>(`/api/kids/children/${childId}/print`, { method: "POST" }),
  mealWeek: (weekStart?: string) =>
    api<{ week: unknown; weekStart: string }>(
      `/api/meals/week${weekStart ? `?weekStart=${encodeURIComponent(weekStart)}` : ""}`,
    ),
  saveMealWeek: (body: Record<string, unknown>) =>
    api<{ week: unknown }>("/api/meals/week", { method: "PUT", body: JSON.stringify(body) }),
  setupScan: (subnetPrefix: string) =>
    api<{ hosts: string[]; port: number }>("/api/setup/scan", {
      method: "POST",
      body: JSON.stringify({ subnetPrefix, maxHosts: 32 }),
    }),
  scheduledNotes: () =>
    api<{ notes: unknown[] }>("/api/scheduled-notes"),
  surpriseNotes: () =>
    api<{
      notes: {
        id: string;
        teaser: string;
        openedAt: string | null;
        openCount: number;
        revokedAt: string | null;
      }[];
    }>("/api/surprise-notes"),
  createSurprise: (body: Record<string, unknown>) =>
    api<{
      surprise: { id: string; revealUrl: string; printed: boolean };
      plainToken: string;
    }>("/api/surprise-notes", { method: "POST", body: JSON.stringify(body) }),
  revokeSurprise: (id: string) =>
    api<{ ok: boolean }>(`/api/surprise-notes/${id}`, { method: "DELETE" }),
  createScheduledNote: (body: Record<string, unknown>) =>
    api<{ note: unknown }>("/api/scheduled-notes", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  sendNoteToPartner: (body: {
    recipientId: string;
    title?: string;
    body: string;
    template: "love" | "reminder" | "shopping";
    deliveryOverride?: "FORCE_PRINT" | "PHONE_ONLY";
    photo?: Record<string, unknown>;
  }) =>
    api<{ sentNoteId: string; printed: boolean; pushSent: number }>("/api/notes/send", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  sentNote: (id: string) =>
    api<{
      note: {
        id: string;
        title: string | null;
        body: string;
        template: string;
        printed: boolean;
        sender: { name: string };
        recipient: { name: string };
      };
    }>(`/api/sent/${id}`),
  voiceStructure: (transcript: string) =>
    api<{ structured: StructuredVoiceNoteWire }>("/api/voice/structure", {
      method: "POST",
      body: JSON.stringify({ transcript }),
    }),
  readSchoolPdf: async (file: File | string) => {
    const form = new FormData();
    if (typeof file === "string") form.append("url", file);
    else form.append("file", file, file.name || "calendar.pdf");
    const res = await fetch("/api/calendar/school-pdf/read", {
      method: "POST",
      body: form,
      credentials: "include",
      headers: csrfToken ? { "x-csrf-token": csrfToken } : {},
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error ?? res.statusText);
    return data as SchoolPdfWire;
  },
  saveSchoolPdf: (label: string, events: { start: string; end: string; title: string }[]) =>
    api<{ source: { id: string; label: string }; count: number }>("/api/calendar/school-pdf", {
      method: "POST",
      body: JSON.stringify({ label, events }),
    }),
  voiceTranscribe: async (audio: Blob) => {
    const form = new FormData();
    form.append("audio", audio, audio.type.includes("mp4") ? "capture.m4a" : "capture.webm");
    const res = await fetch("/api/voice/transcribe", {
      method: "POST",
      body: form,
      credentials: "include",
      headers: csrfToken ? { "x-csrf-token": csrfToken } : {},
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error ?? res.statusText);
    return data as { transcript: string; structured: StructuredVoiceNoteWire };
  },
  voiceCommit: (body: {
    title: string;
    summary: string;
    body: string;
    listTitle: string;
    items: StructuredActionItemWire[];
    printAfterSave?: boolean;
    keepNote?: boolean;
    notify?: boolean;
    visibility?: "shared" | "private";
    listVisibility?: "shared" | "private";
  }) =>
    api<{ noteId: string | null; listId: string; notified: string[] }>("/api/voice/commit", {
      method: "POST",
      body: JSON.stringify(body),
    }),
};

export interface MemberWire {
  id: string;
  name: string;
}

export interface BoardListWire {
  id: string;
  title: string;
  visibility: "SHARED" | "PRIVATE";
}

export interface BoardItemWire {
  id: string;
  title: string;
  status: TodoStatusWire;
  done: boolean;
  dueAt: string | null;
  listId: string;
  listTitle: string;
  listVisibility: "SHARED" | "PRIVATE";
  assignee: { id: string; name: string } | null;
}

export interface InboxCountsWire {
  open: number;
  done: number;
  all: number;
}

export interface InboxItemWire {
  id: string;
  title: string;
  status: TodoStatusWire;
  done: boolean;
  dueAt: string | null;
  doneAt: string | null;
  listId: string;
  listTitle: string;
  completedBy: string | null;
  completedAt: string | null;
  streak: number;
  recurring: string | null;
}

export interface NoteFeedWire {
  id: string;
  title: string | null;
  body: string;
  template: string;
  visibility: "SHARED" | "PRIVATE";
  createdAt: string;
  author: { id: string; name: string; email: string };
}

export interface TodoItemWire {
  id: string;
  title: string;
  status: TodoStatusWire;
  done: boolean;
  dueAt: string | null;
  streak: number;
  assignee?: { id: string; name: string } | null;
}

export interface TodoListWire {
  id: string;
  title: string;
  items: TodoItemWire[];
}

export interface PrinterWire {
  id: string;
  name: string;
  host: string;
  port: number;
  paperWidthMm: number;
  columns: number;
  enabled: boolean;
  role?: "DEFAULT" | "KITCHEN" | "OFFICE";
  statusOffline?: boolean;
  statusPaperOut?: boolean;
  statusPaperLow?: boolean;
  paperUsageCounter?: number;
  lowPaperThreshold?: number | null;
}

export interface PreviewLineWire {
  text: string;
  style: "normal" | "bold" | "large" | "center";
}

export type PreviewItemWire =
  | ({ type: "text" } & PreviewLineWire)
  | {
      type: "bitmap";
      widthPx: number;
      heightPx: number;
      pixels: number[][];
    };

export interface StructuredActionItemWire {
  title: string;
  dueAt: string | null;
  selected: boolean;
  /** Who the to-do is for (a household member id). */
  assigneeId?: string | null;
}

export interface StructuredVoiceNoteWire {
  title: string;
  summary: string;
  suggestedListTitle: string;
  body: string;
  items: StructuredActionItemWire[];
  source: "llm" | "heuristic";
}

export interface CalendarSourceWire {
  id: string;
  label: string;
  type: "GOOGLE" | "ICS" | "UPLOAD";
  visibility: "SHARED" | "PRIVATE";
  lastSyncAt: string | null;
  syncError: string | null;
  color?: string;
  showOnHub?: boolean;
  hubKind?: "" | "lunch" | "school";
  /** The colour the TV uses for this calendar right now. */
  tvColor?: string;
  eventCount?: number;
}

export interface TodayEventWire {
  id: string;
  title: string;
  location: string | null;
  timeLabel: string;
  sourceLabel: string;
  visibility: "SHARED" | "PRIVATE";
  ownerName: string;
}

export interface PrintJobWire {
  id: string;
  label: string;
  status: string;
  error: string | null;
  attempts?: number;
  nextAttemptAt?: string | null;
  createdAt: string;
  ephemeral?: boolean;
  reprintable?: boolean;
}

export interface DiagnosticsWire {
  worker: { state: "running" | "stopped" | "unknown"; lastSeenSecondsAgo: number | null; startedAt: string | null };
  printMode: "tcp" | "file" | "disabled";
  printers: { id: string; name: string; host: string; port: number; enabled: boolean; isDefault: boolean }[];
  jobs: {
    id: string;
    label: string;
    status: string;
    attempts: number;
    nextAttemptAt?: string | null;
    error: string | null;
    createdAt: string;
    printer: string | null;
  }[];
  log: { t: string; level: "info" | "warn" | "error"; source: string; message: string; detail?: string }[];
}


export interface PersonWire {
  id: string;
  name: string;
  login: string;
  role: "ADMIN" | "MEMBER" | "CHILD";
  credentialType?: "PASSWORD" | "PIN";
  mustChangePassword?: boolean;
  childProfileId?: string | null;
}

export interface VoiceCheckWire {
  configured: boolean;
  ok: boolean;
  host: string;
  model: string;
  message: string;
  hint?: string;
}

export interface VoiceSettingsWire {
  transcribe: { url: string; model: string; hasKey: boolean; source: "app" | "container" | "none"; effectiveModel: string };
  llm: { url: string; model: string; hasKey: boolean; source: "app" | "container" | "none"; effectiveModel: string };
}

export interface HubSettingsWire {
  showPhotos: boolean;
  showWeather: boolean;
  showCalendar: boolean;
  showTodos: boolean;
  showChores: boolean;
  showShopping: boolean;
  calendarDays: number;
  calendarWeeks: number;
  /** Highlight colour for today on the TV ("" = default amber). */
  todayColor: string;
  /** Month grid text size; "xl" shows the Big print list instead. */
  calendarTextSize: "xs" | "small" | "medium" | "large" | "xl";
  layout: "auto" | "portrait" | "landscape";
  style: "classic" | "agenda" | "frame";
  photoSeconds: number;
  driveFolderUrl: string;
  photoFit: "cover" | "contain";
  pixelShift: boolean;
  swapHours: number;
  photoBreakMinutes: number;
  quietStart: string;
  quietEnd: string;
  quietMode: "clock" | "black";
  reloadVersion: number;
  showDinner: boolean;
  schoolMenuUrl: string;
  schoolMeals: string;
  showWifi: boolean;
  wifiSsid: string;
  wifiSecurity: "WPA" | "WEP" | "nopass";
  wifiHidden: boolean;
  /** Read-only: whether a Wi-Fi password is saved (the password itself is never sent). */
  wifiPasswordSet: boolean;
  cameraId: string;
  cameraUrl: string;
  cameraSize: "small" | "medium" | "large";
  doorbellEnabled: boolean;
  doorbellAlwaysOn: boolean;
  doorbellAlerts: string;
  securityCamEnabled: boolean;
  securityCamName: string;
  securityCamUrl: string;
  securityCamUser: string;
  /** Read-only: whether a camera password is saved (the password itself is never sent). */
  securityCamPasswordSet: boolean;
  presenceEnabled: boolean;
  presenceIdleMinutes: number;
  screensaverStyle: "pile" | "photos" | "scenery";
  screensaverEffect: "pan" | "fade";
}

export interface HubCamWire {
  id: string;
  name: string;
  group: string;
}

export interface HubNestWire {
  clientId: string;
  clientSecretSet: boolean;
  projectId: string;
  cloudProjectId: string;
  signedIn: boolean;
  deviceLabel: string;
  hasDoorbell: boolean;
  liveVideo: boolean;
  topic: string;
  eventsReady: boolean;
  lastEventType: string;
  lastEventAt: string | null;
  lastError: string;
}

export interface HubDisplayWire {
  id: string;
  name: string;
  lastSeenAt: string | null;
  createdAt: string;
  /** This screen's own choices on top of the main settings (missing when just made). */
  overrides?: HubScreenOverrides;
  /** The main screen: the TV hub settings are its settings. */
  isMain?: boolean;
  /** The screen's size in CSS pixels, as it last reported it. */
  screenW?: number | null;
  screenH?: number | null;
}

/** What one screen may set for itself (see src/lib/hub/display-overrides.ts). */
export type HubScreenOverrides = Partial<
  Pick<
    HubSettingsWire,
    | "showPhotos"
    | "showWeather"
    | "showCalendar"
    | "showTodos"
    | "showChores"
    | "showShopping"
    | "showDinner"
    | "showWifi"
    | "calendarDays"
    | "calendarWeeks"
    | "calendarTextSize"
    | "layout"
    | "style"
    | "photoSeconds"
    | "photoFit"
    | "photoBreakMinutes"
    | "quietMode"
    | "cameraId"
    | "cameraSize"
    | "doorbellEnabled"
    | "doorbellAlwaysOn"
    | "securityCamEnabled"
    | "presenceEnabled"
    | "presenceIdleMinutes"
    | "screensaverStyle"
    | "screensaverEffect"
  >
>;

export interface HubSettingsResponse {
  settings: HubSettingsWire;
  weatherPlace: string | null;
  displays: HubDisplayWire[];
  photos: { driveCount: number; uploadCount: number; driveError: string | null };
}

export interface SchoolPdfWire {
  events: { start: string; end: string; title: string; group: string }[];
  legend: { label: string; fill: string | null; outline: string | null }[];
  notes: string[];
}
