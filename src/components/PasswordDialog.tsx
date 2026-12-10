'use client';

import { useEffect, useRef, useState } from 'react';
import { registerPasswordPrompt } from '@/lib/aiClient';

type PendingPrompt = {
  message?: string;
  resolve: (value: string | null) => void;
};

export function PasswordDialog() {
  const [pending, setPending] = useState<PendingPrompt | null>(null);
  const [value, setValue] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const pendingRef = useRef<PendingPrompt | null>(null);

  useEffect(() => {
    const unregister = registerPasswordPrompt((message?: string) => {
      return new Promise<string | null>((resolve) => {
        if (pendingRef.current) {
          pendingRef.current.resolve(null);
        }
        const next: PendingPrompt = { message, resolve };
        pendingRef.current = next;
        setValue('');
        setLocalError(message ?? null);
        setPending(next);
      });
    });

    return () => {
      unregister();
      if (pendingRef.current) {
        pendingRef.current.resolve(null);
        pendingRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (pending) {
      inputRef.current?.focus();
    }
  }, [pending]);

  useEffect(() => {
    if (!pending) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        const current = pendingRef.current;
        pendingRef.current = null;
        setPending(null);
        current?.resolve(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pending]);

  if (!pending) return null;

  const handleCancel = () => {
    const current = pendingRef.current;
    pendingRef.current = null;
    setPending(null);
    current?.resolve(null);
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = value.trim();
    if (!trimmed) {
      setLocalError('Vui lòng nhập mật khẩu');
      return;
    }
    const current = pendingRef.current;
    pendingRef.current = null;
    setPending(null);
    current?.resolve(trimmed);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-password-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <h2
          id="ai-password-dialog-title"
          className="text-lg font-bold text-slate-900 dark:text-white"
        >
          Nhập mật khẩu dùng chung
        </h2>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
          Tính năng tạo tự động cần mật khẩu dùng chung để bảo vệ lượt sử dụng hằng ngày. Mật
          khẩu sẽ được lưu trên trình duyệt này.
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="ai-shared-password"
              className="sr-only"
            >
              Mật khẩu dùng chung
            </label>
            <input
              ref={inputRef}
              id="ai-shared-password"
              type="password"
              autoComplete="current-password"
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                if (localError) setLocalError(null);
              }}
              placeholder="Nhập mật khẩu..."
              className="w-full rounded-2xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:border-indigo-400"
            />
            {localError && (
              <p
                role="alert"
                className="mt-2 text-xs font-semibold text-rose-600 dark:text-rose-400"
              >
                {localError}
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleCancel}
              className="rounded-2xl border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Huỷ
            </button>
            <button
              type="submit"
              className="rounded-2xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400"
            >
              Xác nhận
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
