import { useCallback, useEffect, useState } from "react";
import { BellOff, Check, RefreshCw } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { AppNotification } from "@/lib/types";
import { toast } from "@/stores/toast";
import { useAuth } from "@/stores/auth";
import { Button } from "@/components/ui/Button";
import { Badge, Card, EmptyState, Skeleton } from "@/components/ui/primitives";
import { cn, relativeTime } from "@/lib/utils";

export function NotificationsSection() {
  const locale = useAuth((s) => s.user?.locale ?? "en");
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setItems(await api.notifications());
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load notifications");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const unread = items ? items.filter((n) => !n.read_at).length : 0;

  const markRead = async (id: string) => {
    setBusyId(id);
    try {
      await api.markNotificationRead(id);
      setItems((prev) => prev?.map((n) => (n.id === id ? { ...n, read_at: new Date().toISOString() } : n)) ?? null);
    } catch (e) {
      toast("error", "Could not mark as read", e instanceof ApiError ? e.message : undefined);
    } finally {
      setBusyId(null);
    }
  };

  const markAll = async () => {
    setMarkingAll(true);
    try {
      await api.markAllNotificationsRead();
      setItems((prev) => prev?.map((n) => ({ ...n, read_at: n.read_at ?? new Date().toISOString() })) ?? null);
      toast("success", "All notifications marked read");
    } catch (e) {
      toast("error", "Could not mark all as read", e instanceof ApiError ? e.message : undefined);
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <Card className="overflow-hidden p-0">
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
        <div className="flex items-center gap-2">
          <p className="text-sm font-medium">Inbox</p>
          {unread > 0 ? <Badge tone="violet">{unread} unread</Badge> : null}
        </div>
        <Button
          variant="ghost"
          size="sm"
          loading={markingAll}
          disabled={items !== null && unread === 0}
          onClick={() => void markAll()}
        >
          Mark all read
        </Button>
      </div>

      {error ? (
        <EmptyState
          icon={<RefreshCw className="size-5" />}
          title="Notifications unavailable"
          description={error}
          action={<Button variant="outline" size="sm" onClick={() => void load()}>Retry</Button>}
        />
      ) : loading && !items ? (
        <div className="space-y-3 p-4">
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-12 w-full" />)}
        </div>
      ) : items && items.length > 0 ? (
        <ul className="divide-y divide-line">
          {items.map((n) => (
            <li
              key={n.id}
              className={cn("flex items-start gap-3 px-4 py-3 transition-colors hover:bg-surface-2/40", !n.read_at && "bg-violet/5")}
            >
              <span
                className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", n.read_at ? "bg-line-strong" : "bg-violet")}
                aria-label={n.read_at ? "read" : "unread"}
              />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                  {n.title}
                  <span className="text-2xs font-normal text-ink-muted">{relativeTime(n.created_at, locale)}</span>
                </p>
                <p className="mt-0.5 text-xs text-ink-muted">{n.body}</p>
              </div>
              {!n.read_at ? (
                <Button
                  variant="ghost"
                  size="sm"
                  loading={busyId === n.id}
                  icon={<Check className="size-3.5" />}
                  onClick={() => void markRead(n.id)}
                >
                  Mark read
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={<BellOff className="size-5" />} title="No notifications" description="You are all caught up." />
      )}
    </Card>
  );
}
