import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../lib/api';

interface NotificationItem {
  id: string;
  workOrderId: string | null;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

export default function NotificationBell() {
  const navigate = useNavigate();
  const containerRef = useRef<HTMLDivElement>(null);

  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);

  const fetchNotifications = useCallback(async () => {
    try {
      const res = await api.get<{ items: NotificationItem[]; unreadCount: number }>(
        '/notifications',
        { params: { limit: 20 } }
      );
      setItems(res.data.items);
      setUnreadCount(res.data.unreadCount);
    } catch {
      // Non-blocking background poll
    }
  }, []);

  useEffect(() => {
    fetchNotifications();
    const timer = window.setInterval(fetchNotifications, 30000);
    return () => window.clearInterval(timer);
  }, [fetchNotifications]);

  useEffect(() => {
    if (!open) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [open]);

  const handleToggle = async () => {
    const nextOpen = !open;
    setOpen(nextOpen);
    if (nextOpen) {
      setLoading(true);
      await fetchNotifications();
      setLoading(false);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await api.patch('/notifications/read-all');
      setItems((prev) => prev.map((item) => ({ ...item, isRead: true })));
      setUnreadCount(0);
    } catch {
      // Ignore transient failure
    }
  };

  const handleClickItem = async (item: NotificationItem) => {
    if (!item.isRead) {
      try {
        await api.patch(`/notifications/${item.id}/read`);
        setItems((prev) =>
          prev.map((entry) => (entry.id === item.id ? { ...entry, isRead: true } : entry))
        );
        setUnreadCount((prev) => Math.max(0, prev - 1));
      } catch {
        // Proceed with navigation even if read-update fails
      }
    }

    setOpen(false);
    if (item.workOrderId) {
      navigate(`/work-orders/${item.workOrderId}`);
    }
  };

  return (
    <div ref={containerRef} style={{ position: 'relative', display: 'inline-block' }}>
      <button
        type="button"
        onClick={handleToggle}
        style={{
          padding: '8px 12px',
          backgroundColor: unreadCount > 0 ? '#ffc107' : '#e9ecef',
          color: '#212529',
          border: '1px solid #ccc',
          borderRadius: '4px',
          cursor: 'pointer',
          fontWeight: 'bold',
          fontSize: '13px',
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
        }}
      >
        <span>Alerts</span>
        {unreadCount > 0 && (
          <span
            style={{
              backgroundColor: '#dc3545',
              color: '#fff',
              borderRadius: '10px',
              padding: '1px 7px',
              fontSize: '11px',
            }}
          >
            {unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          style={{
            position: 'absolute',
            right: 0,
            top: 'calc(100% + 6px)',
            width: '340px',
            maxHeight: '420px',
            overflowY: 'auto',
            backgroundColor: '#fff',
            border: '1px solid #ccc',
            borderRadius: '8px',
            boxShadow: '0 6px 20px rgba(0,0,0,0.14)',
            zIndex: 1000,
          }}
        >
          <div
            style={{
              padding: '12px 14px',
              borderBottom: '1px solid #eee',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <strong style={{ fontSize: '14px' }}>Notifications ({unreadCount} unread)</strong>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#0056b3',
                  cursor: 'pointer',
                  fontSize: '12px',
                  fontWeight: 'bold',
                  padding: 0,
                }}
              >
                Mark all read
              </button>
            )}
          </div>

          {loading ? (
            <div style={{ padding: '16px', fontSize: '13px', color: '#666' }}>Loading...</div>
          ) : items.length === 0 ? (
            <div style={{ padding: '18px', fontSize: '13px', color: '#666', textAlign: 'center' }}>
              No notifications yet.
            </div>
          ) : (
            <div>
              {items.map((item) => (
                <div
                  key={item.id}
                  onClick={() => handleClickItem(item)}
                  style={{
                    padding: '12px 14px',
                    borderBottom: '1px solid #f1f3f5',
                    backgroundColor: item.isRead ? '#fff' : '#f0f7ff',
                    cursor: item.workOrderId ? 'pointer' : 'default',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: '8px',
                      marginBottom: '4px',
                    }}
                  >
                    <strong
                      style={{
                        fontSize: '13px',
                        color: item.type === 'SLA_BREACHED' ? '#dc3545' : '#222',
                      }}
                    >
                      {item.title}
                    </strong>
                    {!item.isRead && (
                      <span
                        style={{
                          width: '8px',
                          height: '8px',
                          borderRadius: '50%',
                          backgroundColor: '#0d6efd',
                          flexShrink: 0,
                          marginTop: '4px',
                        }}
                      />
                    )}
                  </div>
                  <div style={{ fontSize: '12px', color: '#555', marginBottom: '4px' }}>
                    {item.message}
                  </div>
                  <small style={{ fontSize: '11px', color: '#888' }}>
                    {new Date(item.createdAt).toLocaleString()}
                  </small>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}