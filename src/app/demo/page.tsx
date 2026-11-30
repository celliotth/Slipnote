import { BRAND } from "@/config/brand";
import { ReceiptPreview } from "@/components/ReceiptPreview";
import { formatNoteReceipt, receiptToPreviewItems } from "@slipnote/print-engine";

export default async function DemoPage() {
  const receipt = await formatNoteReceipt({
    template: "love",
    title: "Hey you",
    body: "Today’s list is on the fridge — also I left you a QR to our playlist.",
    columns: 48,
    qrPayload: "https://example.com/playlist",
    printedAt: new Date("2026-11-30T18:00:00Z"),
  });
  const preview = receiptToPreviewItems(receipt);

  return (
    <div className="mx-auto min-h-dvh max-w-md bg-stone-950 px-4 py-5 text-stone-100">
      <h1 className="text-lg font-semibold">{BRAND.name}</h1>
      <p className="text-xs text-stone-400">Mobile home — demo (QR + receipt preview)</p>
      <h2 className="mb-3 mt-6 text-sm text-stone-400">Receipt preview</h2>
      <ReceiptPreview items={preview} columns={48} />
    </div>
  );
}