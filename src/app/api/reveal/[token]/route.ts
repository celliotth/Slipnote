import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";
import { requireApiAuth } from "@/lib/auth/guard";
import { inboundRateLimited } from "@/lib/inbound/rate-limit";
import { evaluateSurpriseAccess } from "@/lib/surprise/access";
import { openSurprisePayload } from "@/lib/surprise/content";
import { isSurpriseTokenPlain, surpriseTokenLookup } from "@/lib/surprise/token";
import { pushToUser } from "@/lib/push/send";

type Params = { params: Promise<{ token: string }> };

export async function GET(req: Request, { params }: Params) {
  const { token } = await params;
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (inboundRateLimited(`reveal:${ip}`, 40)) {
    return jsonError("Rate limited", 429);
  }
  if (!isSurpriseTokenPlain(token)) return jsonError("Not found", 404);
  if (inboundRateLimited(`reveal-token:${surpriseTokenLookup(token)}`, 15)) {
    return jsonError("Rate limited", 429);
  }

  let lookup: string;
  try {
    lookup = surpriseTokenLookup(token);
  } catch {
    return jsonError("Not found", 404);
  }

  const note = await prisma.surpriseNote.findUnique({
    where: { tokenLookup: lookup },
    include: { sender: { select: { name: true } } },
  });
  if (!note) return jsonError("Not found", 404);

  const auth = await requireApiAuth(false);
  const viewerId = "error" in auth || !auth.session ? null : auth.session.userId;

  const gate = evaluateSurpriseAccess({
    accessMode: note.accessMode,
    recipientId: note.recipientId,
    unlockAt: note.unlockAt,
    expiresAt: note.expiresAt,
    oneTimeView: note.oneTimeView,
    openCount: note.openCount,
    revokedAt: note.revokedAt,
    viewerUserId: viewerId,
    now: new Date(),
  });

  if (!gate.allowed) {
    const status =
      gate.reason === "recipient_required" || gate.reason === "wrong_recipient" ? 401 : 403;
    return NextResponse.json(
      {
        error: gate.reason,
        unlockAt: note.unlockAt?.toISOString() ?? null,
        expiresAt: note.expiresAt?.toISOString() ?? null,
      },
      { status },
    );
  }

  const payload = openSurprisePayload(note.bodyCiphertext);
  const firstOpen = !note.openedAt;

  const updated = await prisma.surpriseNote.update({
    where: { id: note.id },
    data: {
      openedAt: note.openedAt ?? new Date(),
      openCount: { increment: 1 },
    },
  });

  if (firstOpen) {
    await pushToUser(note.senderId, {
      title: "Surprise opened!",
      body: note.teaser,
      url: "/surprise",
    }).catch(() => undefined);
  }

  return jsonOk({
    opened: true,
    firstOpen,
    openCount: updated.openCount,
    senderName: note.sender.name,
    template: note.template,
    teaser: note.teaser,
    payload,
  });
}