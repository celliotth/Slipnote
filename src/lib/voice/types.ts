export interface StructuredActionItem {
  title: string;
  dueAt: string | null;
  selected: boolean;
  /** The household member this to-do is for. */
  assigneeId?: string | null;
}

export interface StructuredVoiceNote {
  title: string;
  summary: string;
  suggestedListTitle: string;
  body: string;
  items: StructuredActionItem[];
  source: "llm" | "heuristic";
}