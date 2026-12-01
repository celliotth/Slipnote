"use client";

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
  const [tab, setTab] = useState<TodoStatusWire>("TODO");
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

  const selectCls =
    "shrink-0 rounded-full border border-[var(--line)] bg-[var(--surface)] py-1.5 pl-3 pr-2 text-sm text-[var(--foreground)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]";

  return (
    <div className="mx-auto min-h-dvh max-w-md px-5 pb-10 pt-10 md:max-w-none md:px-10 md:pt-14">
      <div className="flex items-end justify-between gap-3">
        <h1 className="text-[26px] font-semibold tracking-tight">Board</h1>
        <QuickPrintButton preview={{ kind: "today" }} compact />
      </div>

      <div className="no-scrollbar -mx-5 mt-5 flex gap-2 overflow-x-auto px-5 md:mx-0 md:flex-wrap md:overflow-visible md:px-0">
        <select className={selectCls} value={listId} onChange={(e) => setListId(e.target.value)} aria-label="List">
          <option value="">All lists</option>
          {lists.map((l) => (
            <option key={l.id} value={l.id}>
              {l.title}
            </option>
          ))}
        </select>
        <select className={selectCls} value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)} aria-label="Assigned to">
          <option value="">Anyone</option>
          <option value="unassigned">Unassigned</option>
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
        <select className={selectCls} value={visibility} onChange={(e) => setVisibility(e.target.value as typeof visibility)} aria-label="Visibility">
          <option value="all">Shared and private</option>
          <option value="SHARED">Shared</option>
          <option value="PRIVATE">Private (mine)</option>
        </select>
      </div>

      <div role="tablist" aria-label="Status" className="mt-5 flex border-b border-[var(--line)] md:hidden">
        {BOARD_STATUSES.map((status) => {
          const st = status as TodoStatusWire;
          const active = tab === st;
          return (
            <button
              key={st}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(st)}
              className={`-mb-px flex-1 border-b-2 py-2.5 text-[13px] font-medium outline-none focus-visible:bg-[var(--surface)] ${
                active ? "border-[var(--accent)] text-[var(--foreground)]" : "border-transparent text-[var(--muted)]"
              }`}
            >
              {LABEL[st]} <span className="opacity-70">{byStatus[st].length}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-2 md:mt-6 md:grid md:grid-cols-4 md:items-start md:gap-4">
        {BOARD_STATUSES.map((status) => (
          <Column
            key={status}
            title={LABEL[status as TodoStatusWire]}
            status={status as TodoStatusWire}
            visibleOnMobile={tab === status}
            items={byStatus[status as TodoStatusWire]}
            dragId={dragId}
            onDragStart={onDragStart}
            onDrop={() => onDropColumn(status as TodoStatusWire)}
            onStatusPick={setStatus}
            bindLongPress={bindLongPress}
          />
        ))}
      </div>
    </div>
  );
}

function Column({
  title,
  status,
  visibleOnMobile,
  items,
  dragId,
  onDragStart,
  onDrop,
  onStatusPick,
  bindLongPress,
}: {
  title: string;
  status: TodoStatusWire;
  visibleOnMobile: boolean;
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
      className={`${visibleOnMobile ? "block" : "hidden"} min-w-0 md:block md:rounded-2xl md:bg-[var(--surface)] md:p-3`}
      aria-label={title}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        onDrop();
      }}
    >
      <h2 className="mb-2 hidden items-center justify-between px-1 text-sm font-medium md:flex">
        {title}
        <span className="rounded-full bg-[var(--background)] px-2 py-0.5 text-xs text-[var(--muted)]">{items.length}</span>
      </h2>
      {items.length === 0 ? (
        <p className="py-10 text-center text-sm text-[var(--muted)] md:rounded-xl md:border md:border-dashed md:border-[var(--line)] md:py-8">
          Nothing here.
        </p>
      ) : (
        <ul className="divide-y divide-[var(--line)] md:space-y-2 md:divide-y-0">
          {items.map((item) => (
            <li
              key={item.id}
              draggable
              onDragStart={() => onDragStart(item.id)}
              {...bindLongPress(item.id)}
              className={`flex cursor-grab items-center gap-3 py-3.5 md:flex-wrap md:rounded-xl md:border md:border-[var(--line)] md:bg-[var(--background)] md:px-3 md:py-3 ${dragId === item.id ? "opacity-60" : ""}`}
            >
              <div className="min-w-0 flex-1 md:basis-full">
                <p className={`text-[15px] ${item.done ? "text-[var(--muted)] line-through" : ""}`}>{item.title}</p>
                <p className="mt-0.5 text-xs text-[var(--muted)]">
                  {item.listTitle}
                  {item.listVisibility === "PRIVATE" ? " · private" : ""}
                  {item.assignee ? ` · ${item.assignee.name}` : ""}
                </p>
              </div>
              <select
                className="shrink-0 rounded-full border border-[var(--line)] bg-transparent py-1 pl-2.5 pr-1.5 text-xs md:mr-auto text-[var(--muted)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                value={item.status}
                onChange={(e) => onStatusPick(item.id, e.target.value as TodoStatusWire)}
                aria-label={`Move ${item.title}`}
              >
                {BOARD_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {BOARD_STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
              <QuickPrintButton
                compact
                preview={{ kind: "item", itemId: item.id, label: item.title }}
                source={{ sourceItemId: item.id }}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
