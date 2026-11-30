export interface ParsedIcsEvent {
  uid: string;
  baseUid: string;
  title: string;
  location: string | null;
  startAt: Date;
  endAt: Date;
  allDay: boolean;
}

export interface TodayCalendarEvent {
  id: string;
  title: string;
  location: string | null;
  startAt: string;
  endAt: string;
  allDay: boolean;
  timeLabel: string;
  sourceLabel: string;
  visibility: "SHARED" | "PRIVATE";
  ownerName: string;
}

export interface GoogleTokenSecret {
  accessToken: string;
  refreshToken: string;
  expiryDate: number;
  calendarId: string;
}

export interface IcsSecret {
  url: string;
}