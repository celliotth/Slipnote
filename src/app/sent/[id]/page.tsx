"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { clientApi, setCsrfToken } from "@/lib/client-api";

export default function SentNotePage({ params }: { params: Promise<{ id: string }> }) {
  const [id, setId] = useState<string>("");
  const [body, setBody] = useState("");
  const [title, setTitle] = useState<string | null>(null);
  const [from, setFrom] = useState("");

  useEffect(() => {
    params.then((p) => setId(p.id));
  }, [params]);

  useEffect(() => {
    if (!id) return;
    clientApi
      .me()
      .then((me) => {
        if (me.csrfToken) setCsrfToken(me.csrfToken);
        return clientApi.sentNote(id);
      })
      .then((res) => {
        setBody(res.note.body);
        setTitle(res.note.title);
        setFrom(res.note.sender.name);
      })
      .catch(() => undefined);
  }, [id]);

  return (
    <div className="min-h-dvh bg-stone-950 px-4 py-5 text-stone-100">
      <Link href="/" className="text-sm text-amber-400">
        ← Home
      </Link>
      <h1 className="mt-2 text-lg font-semibold">{title ?? "Note for you"}</h1>
      <p className="text-xs text-stone-500">From {from}</p>
      <p className="mt-4 whitespace-pre-wrap text-sm">{body}</p>
    </div>
  );
}