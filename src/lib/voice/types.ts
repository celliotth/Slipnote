export interface StructuredActionItem {
  title: string;
  dueAt: string | null;
  selected: boolean;
}

export interface StructuredVoiceNote {
  title: string;
  summary: string;
  suggestedListTitle: string;
  body: string;
  items: StructuredActionItem[];
  source: "llm" | "heuristic";
}