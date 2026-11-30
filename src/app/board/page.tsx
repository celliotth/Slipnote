"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BOARD_STATUS_LABELS, BOARD_STATUSES } from "@/lib/todos/status-labels";
import {
  clientApi,
  setCsrfToken,
  type BoardItemWire,
  type TodoStatusWire,
} from "@/lib/client-api";
import { QuickPrintButton } from "@/components/QuickPrintButton";

const LABEL: Record<TodoStatusWire, string> = {
  TODO: BOARD_STATUS_LABELS.TODO,
  IN_PROGRESS: BOARD_STATUS_LABELS.IN_PROGRESS,
  ON_HOLD: BOARD_STATUS_LABELS.ON_HOLD,
  DONE: BOARD_STATUS_LABELS.DONE,
};

export default function BoardPage() {
  const [items, setItems] = useState<BoardItemWire[]>([]);
  const [lists, setLists] = useState<{ id: string; title: string }[]>([]);
  const [members, setMembers] = useState<{ id: string; name: string }[]>([]);
  const [listId, setListId] = useState("");
  const [assigneeId, setAssigneeId] = useState("");
  const [visibility, setVisibility] = useState<"all" | "SHARED" | "PRIVATE">("all");
  const [dragId, setDragId] = useState<string | null>(null);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    const me = await clientApi.me();
    if (me.csrfToken) setCsrfToken(me.csrfToken);
    const data = await clientApi.boardItems({
      listId: listId || undefined,
      assigneeId: assigneeId || undefined,
      visibility,
    });
    setItems(data.items);
    setLists(data.lists);
    setMembers(data.members);
  }, [listId, assigneeId, visibility]);

  useEffect(() => {
    load().catch(() => undefined);
  }, [load]);

  const byStatus = useMemo(() => {
    const map: Record<TodoStatusWire, BoardItemWire[]> = {
      TODO: [],
      IN_PROGRESS: [],
      ON_HOLD: [],
      DONE: [],
    };
    for (const item of items) map[item.status].push(item);
    return map;
  }, [items]);

  async function setStatus(id: string, status: TodoStatusWire) {
    await clientApi.patchItem(id, { status });
    await load();
  }

  function onDragStart(id: string) {
    setDragId(id);
  }

  function onDropColumn(status: TodoStatusWire) {
    if (!dragId) return;
  void setStatus(dragId, status).finally(() => setDragId(null));
  }

  function bindLongPress(id: string) {
    return {
      onTouchStart: () => {
        longPressTimer.current = setTimeout(() => setDragId(id), 450);
      },
      onTouchEnd: () => {
        if (longPressTimer.current) clearTimeout(longPressTimer.current);
      },
    };
  }

  return (
    <div className="min-h-dvh bg-stone-950 px-2 py-4 pb-24 text-stone-100">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-2">
        <div className="flex items-center gap-3">
          <Link href="/" className="text-sm text-amber-400">
            ← Home
          </Link>
          <h1 className="text-lg font-semibold">Board</h1>
        </div>
        <QuickPrintButton preview={{ kind: "today" }} compact />
      </div>

      <div className="mb-4 grid gap-2 px-2 sm:grid-cols-3">
        <select
          className="rounded-lg border border-stone-800 bg-stone-900 px-2 py-2 text-sm"
          value={listId}
          onChange={(e) => setListId(e.target.value)}
        >
          <option value="">All lists</option>
          {lists.map((l) => (
            <option key={l.id} value={l.id}>
              {l.title}
            </option>
          ))}
        </select>
        <select
          className="rounded-lg border border-stone-800 bg-stone-900 px-2 py-2 text-sm"
          value={assigneeId}
          onChange={(e) => setAssigneeId(e.target.value)}
        >
          <option value="">Anyone</option>
          <option value="unassigned">Unassigned</option>
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
        <select
          className="rounded-lg border border-stone-800 bg-stone-900 px-2 py-2 text-sm"
          value={visibility}
          onChange={(e) => setVisibility(e.target.value as typeof visibility)}
        >
          <option value="all">All visibility</option>
          <option value="SHARED">Shared</option>
          <option value="PRIVATE">Private (mine)</option>
        </select>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-4 md:grid md:grid-cols-4 md:overflow-visible">
        {BOARD_STATUSES.map((status) => (
          <Column
            key={status}
            title={LABEL[status as TodoStatusWire]}
            status={status as TodoStatusWire}
            items={byStatus[status as TodoStatusWire]}
            dragId={dragId}
            onDragStart={onDragStart}
            onDrop={() => onDropColumn(status as TodoStatusWire)}
            onStatusPick={setStatus}
            bindLongPress={bindLongPress}
          />
        ))}
      </div>
      {dragId ? (
        <p className="fixed bottom-20 left-0 right-0 text-center text-xs text-amber-400 md:hidden">
          Drag mode — tap a column header to move
        </p>
      ) : null}
    </div>
  );
}

function Column({
  title,
  status,
  items,
  dragId,
  onDragStart,
  onDrop,
  onStatusPick,
  bindLongPress,
}: {
  title: string;
  status: TodoStatusWire;
  items: BoardItemWire[];
  dragId: string | null;
  onDragStart: (id: string) => void;
  onDrop: () => void;
  onStatusPick: (id: string, status: TodoStatusWire) => void;
  bindLongPress: (id: string) => {
    onTouchStart: () => void;
    onTouchEnd: () => void;
  };
}) {
  return (
    <section
      className="min-w-[78vw] flex-1 rounded-xl border border-stone-800 bg-stone-900/50 md:min-w-0"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        onDrop();
      }}
    >
      <header
        className="border-b border-stone-800 px-3 py-2 text-sm font-medium text-stone-300"
        onClick={() => {
          if (dragId) onStatusPick(dragId, status);
        }}
      >
        {title} <span className="text-stone-500">({items.length})</span>
      </header>
      <ul className="space-y-2 p-2">
        {items.map((item) => (
          <li
            key={item.id}
            draggable
            onDragStart={() => onDragStart(item.id)}
            {...bindLongPress(item.id)}
            className={`rounded-lg border border-stone-800 bg-stone-950 p-2 ${
              dragId === item.id ? "ring-2 ring-amber-500" : ""
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <p className={`text-sm ${item.done ? "text-stone-500 line-through" : ""}`}>
                  {item.title}
                </p>
                <p className="text-[10px] text-stone-500">
                  {item.listTitle}
                  {item.listVisibility === "PRIVATE" ? " · 🔒" : ""}
                  {item.assignee ? ` · ${item.assignee.name}` : ""}
                </p>
              </div>
              <QuickPrintButton
                compact
                preview={{ kind: "item", itemId: item.id, label: item.title }}
                source={{ sourceItemId: item.id }}
              />
            </div>
            <select
              className="mt-2 w-full rounded border border-stone-800 bg-stone-900 px-1 py-1 text-xs md:hidden"
              value={item.status}
              onChange={(e) => onStatusPick(item.id, e.target.value as TodoStatusWire)}
              aria-label="Status"
            >
              {BOARD_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {BOARD_STATUS_LABELS[s]}
                </option>
              ))}
            </select>
          </li>
        ))}
      </ul>
    </section>
  );
}