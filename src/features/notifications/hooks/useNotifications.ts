import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuthStore } from '../../../stores/useAuthStore';
import { notificationApi } from '../api/notificationApi';
import type { NotificationListResponse } from '../types';

export function useNotifications(enabled = true) {
  const session = useAuthStore((state) => {
    const user = state.user;
    return user?.tenantId ? JSON.stringify([user.tenantId, user.id, user.role, user.branchId]) : null;
  });
  const [snapshot, setSnapshot] = useState<{ session: string; data: NotificationListResponse }>();
  const [loading, setLoading] = useState(false);
  const requestVersion = useRef(0);

  const fetchNotifications = useCallback(async () => {
    if (!enabled || !session) return;
    const version = ++requestVersion.current;
    setLoading(true);
    try {
      const data = await notificationApi.getMyNotifications(20);
      if (version === requestVersion.current) setSnapshot({ session, data });
    } catch {
      // Giữ nguyên state hiện tại nếu tạm mất kết nối
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, [enabled, session]);

  // Mutations started in an old session must not trigger a refresh for that session.
  const refreshRef = useRef<typeof fetchNotifications | null>(null);
  useEffect(() => {
    refreshRef.current = fetchNotifications;
    return () => { refreshRef.current = null; };
  }, [fetchNotifications]);

  useEffect(() => {
    if (!enabled || !session) return;
    void fetchNotifications();

    return () => {
      requestVersion.current++;
    };
  }, [enabled, session, fetchNotifications]);

  const markAsRead = useCallback(async (id: string) => {
    try {
      await notificationApi.markAsRead(id);
    } catch {
      // Restore the server view if the mutation failed.
    }
    if (refreshRef.current === fetchNotifications) void fetchNotifications();
  }, [fetchNotifications]);

  const markAllAsRead = useCallback(async () => {
    try {
      await notificationApi.markAllAsRead();
    } catch {
      // Restore the server view if the mutation failed.
    }
    if (refreshRef.current === fetchNotifications) void fetchNotifications();
  }, [fetchNotifications]);

  const current = enabled && snapshot?.session === session ? snapshot.data : undefined;
  return {
    items: current?.items ?? [],
    unreadCount: current?.unreadCount ?? 0,
    loading: enabled && !!session && loading,
    refresh: fetchNotifications,
    markAsRead,
    markAllAsRead,
  };
}
