import { BRAND } from "@/config/brand";
import { ReceiptPreview } from "@/components/ReceiptPreview";
import { formatTodoItemReceipt, receiptToPreviewLines } from "@slipnote/print-engine";

/** Static demo for docs screenshots — no auth, no database. */
export default function DemoPage() {
  const receipt = formatTodoItemReceipt({
    subtitle: "Today",
    columns: 48,
    items: [
      { title: "Pick up flowers", done: false, dueAt: new Date() },
      { title: "Take bins out", done: true },
      { title: "Plan date night", done: false },
    ],
  });
  const preview = receiptToPreviewLines(receipt);

  return (
    <div className="mx-auto min-h-dvh max-w-md bg-stone-950 px-4 py-5 text-stone-100">
      <h1 className="text-lg font-semibold">{BRAND.name}</h1>
      <p className="text-xs text-stone-400">Mobile home — demo</p>
      <div className="mt-5 grid gap-2 sm:grid-cols-2">
        <div className="rounded-xl bg-amber-500 py-3 text-center text-sm font-medium text-stone-950">
          Preview today
        </div>
        <div className="rounded-xl border border-amber-500/50 py-3 text-center text-sm">Print</div>
      </div>
      <h2 className="mb-3 mt-6 text-sm text-stone-400">Receipt preview</h2>
      <ReceiptPreview lines={preview} columns={48} />
    </div>
  );
}