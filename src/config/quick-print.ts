export type QuickPrintTemplateId = "love" | "thinking" | "reminder" | "hug";

export const QUICK_PRINT_TEMPLATES: {
  id: QuickPrintTemplateId;
  label: string;
  defaultBody: string;
}[] = [
  { id: "love", label: "Love Note", defaultBody: "Thinking of you 💛" },
  { id: "thinking", label: "Thinking of You", defaultBody: "Just wanted you to know I'm thinking of you." },
  { id: "reminder", label: "Gentle Reminder", defaultBody: "" },
  { id: "hug", label: "Send a Hug", defaultBody: "Sending you a hug 🤗" },
];

export function quickPrintReceiptTitle(id: QuickPrintTemplateId): string {
  const row = QUICK_PRINT_TEMPLATES.find((t) => t.id === id);
  return row?.label ?? "Quick note";
}