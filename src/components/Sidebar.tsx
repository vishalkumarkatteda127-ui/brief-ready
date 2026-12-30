import { useState } from 'react';
import type { AuthUser } from '../types/auth';
import {
  FileText,
  Plus,
  Trash2,
  LogOut,
  Search,
  X,
  Loader2,
  Download,
  History,
} from 'lucide-react';
import type { BriefReview } from '../types/brief';
import { downloadBriefFile } from '../lib/briefExport';

interface SidebarProps {
  user: AuthUser;
  briefs: BriefReview[];
  activeBriefId: string | undefined;
  loadingBriefs: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onNewReview: () => void;
  onSelectBrief: (brief: BriefReview) => void;
  onDeleteBrief: (briefId: string) => void;
  onSignOut: () => void;
}

function formatHistoryTimestamp(iso?: string | null): string {
  if (!iso) return 'Just now';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Saved';
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  const timePart = date.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
  if (sameDay) return `Today, ${timePart}`;
  return `${date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, ${timePart}`;
}

export function Sidebar({
  user,
  briefs,
  activeBriefId,
  loadingBriefs,
  mobileOpen,
  onCloseMobile,
  onNewReview,
  onSelectBrief,
  onDeleteBrief,
  onSignOut,
}: SidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredBriefs = normalizedQuery
    ? briefs.filter(
        (b) =>
          b.title.toLowerCase().includes(normalizedQuery) ||
          b.originalRequest.toLowerCase().includes(normalizedQuery)
      )
    : briefs;

  const content = (
    <div className="h-full flex flex-col bg-[#F3F1EB] border-r border-[#E5E1D8] w-72">
      <div className="px-5 py-5 flex items-center justify-between border-b border-[#E5E1D8]">
        <button
          type="button"
          onClick={() => {
            onNewReview();
            onCloseMobile();
          }}
          className="font-display text-xl font-semibold tracking-tight text-[#172026] whitespace-nowrap"
        >
          BriefReady
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close history menu"
          className="lg:hidden p-1.5 rounded-md text-[#4E5B65] hover:bg-[#E5E1D8]/60"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 space-y-3">
        <button
          type="button"
          onClick={() => {
            onNewReview();
            onCloseMobile();
          }}
          className="w-full flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] text-sm font-medium text-white bg-[#0F6A63] hover:bg-[#0B534E] rounded-lg transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>New review</span>
        </button>

        {briefs.length > 0 && (
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#6C7881] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search review history"
              aria-label="Search review history"
              className="w-full pl-8 pr-3 py-2 text-xs text-[#172026] bg-white border border-[#E5E1D8] rounded-lg focus:border-[#0F6A63] placeholder:text-[#8E989F]"
            />
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto px-3 pb-4">
        <div className="px-2 pb-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-medium text-[#4E5B65]">
            <History className="w-3.5 h-3.5 text-[#6C7881]" />
            <span>Review history</span>
            <span className="font-mono-tabular text-[#6C7881]">({briefs.length})</span>
          </div>
        </div>

        {loadingBriefs ? (
          <div className="flex items-center gap-2 px-2 py-4 text-xs text-[#6C7881]">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>Loading history…</span>
          </div>
        ) : filteredBriefs.length === 0 ? (
          <p className="px-2 py-3 text-xs text-[#6C7881] leading-relaxed">
            {normalizedQuery
              ? 'No previous reviews match your search.'
              : 'Your completed reviews are saved here automatically so you can reopen or download them anytime.'}
          </p>
        ) : (
          <ul className="space-y-1">
            {filteredBriefs.map((item) => {
              const isActive = Boolean(activeBriefId && item.id === activeBriefId);
              const isConfirming = confirmDeleteId === item.id;
              return (
                <li
                  key={item.id}
                  className={`group rounded-lg transition-colors ${
                    isActive
                      ? 'bg-white border border-[#D0CAC0]'
                      : 'border border-transparent hover:bg-white/75'
                  }`}
                >
                  <div className="flex items-start gap-1.5 p-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectBrief(item);
                        onCloseMobile();
                      }}
                      className="flex-1 min-w-0 text-left space-y-1"
                    >
                      <div className="flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5 shrink-0 text-[#0F6A63]" />
                        <span className="text-sm font-medium text-[#172026] truncate">
                          {item.title}
                        </span>
                      </div>
                      <p className="text-xs text-[#6C7881] tabular-nums pl-5 truncate">
                        {formatHistoryTimestamp(item.updatedAt)}
                      </p>
                      <p className="text-[11px] text-[#6C7881] tabular-nums pl-5">
                        {item.confirmed.length} confirmed · {item.unclear.length} unclear ·{' '}
                        {item.missing.length} missing
                      </p>
                    </button>

                    {item.id && (
                      <div className="shrink-0 flex flex-col items-end gap-1">
                        {isConfirming ? (
                          <div className="flex items-center gap-1 pt-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteBrief(item.id!);
                                setConfirmDeleteId(null);
                              }}
                              className="px-2 py-1 text-xs font-medium text-white bg-[#8C2F39] rounded hover:bg-[#70242D]"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-1.5 py-1 text-xs text-[#4E5B65] hover:text-[#172026]"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => downloadBriefFile(item, 'md')}
                              title="Download review (.md)"
                              aria-label={`Download ${item.title}`}
                              className="p-1.5 rounded text-[#6C7881] opacity-70 group-hover:opacity-100 focus:opacity-100 hover:text-[#0F6A63] hover:bg-[#ECF5F4] transition-opacity"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(item.id!)}
                              title="Delete review"
                              aria-label={`Delete ${item.title}`}
                              className="p-1.5 rounded text-[#6C7881] opacity-70 group-hover:opacity-100 focus:opacity-100 hover:text-[#8C2F39] hover:bg-[#FBF1F2] transition-opacity"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Account footer */}
      <div className="p-4 border-t border-[#E5E1D8] bg-[#F3F1EB]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt=""
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-full object-cover shrink-0 border border-[#D0CAC0]"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-[#ECF5F4] border border-[#B9DCD8] text-[#0F6A63] flex items-center justify-center text-xs font-semibold shrink-0">
                {(user.name || user.email || 'U').slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-medium text-[#172026] truncate">
                {user.name || 'Workspace'}
              </p>
              <p className="text-xs text-[#6C7881] truncate">{user.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            title="Sign out"
            aria-label="Sign out"
            className="p-2 rounded-lg text-[#4E5B65] hover:text-[#172026] hover:bg-[#E5E1D8]/70 shrink-0 transition-colors"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0 h-screen sticky top-0">{content}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#172026]/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
