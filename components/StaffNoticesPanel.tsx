"use client";

import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/Providers";
import {
  extractGoogleDriveInfo,
  formatBytes,
  type ModuleAttachment,
  type StaffNotice,
  type StaffNoticeCategory,
  type StaffNoticePriority,
} from "@/lib/teachingModules";
import { formatIstDateTime12h } from "@/lib/dateTime";
import {
  getAttachmentBadge,
  resolveInlinePreviewUrl,
  type StaffRecipientOption,
} from "@/components/TeachingModulesPortal";
import {
  Bell,
  Plus,
  Send,
  Trash2,
  X,
  Eye,
  Download,
  Upload,
  Loader2,
  Check,
  Users,
  CheckCircle2,
  AlertCircle,
  Pencil,
  RefreshCw,
} from "lucide-react";

type Props = {
  compact?: boolean;
  forUserId?: string;
  forUserRole?: string;
};

export function StaffNoticesPanel({
  compact = false,
  forUserId,
  forUserRole,
}: Props) {
  const { session, activeWing, profile, isViewingAsUser } = useAuth();
  const effectiveTargetId = forUserId || (isViewingAsUser ? profile?.id : undefined);
  const effectiveTargetRole = forUserRole || (isViewingAsUser ? profile?.role : undefined);
  const [notices, setNotices] = useState<StaffNotice[]>([]);
  const [staffOptions, setStaffOptions] = useState<StaffRecipientOption[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Preview & Download state
  const [previewTarget, setPreviewTarget] = useState<{
    noticeTitle: string;
    noticeId: string;
    att: ModuleAttachment;
  } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  // Compose / Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingNotice, setEditingNotice] = useState<StaffNotice | null>(null);
  const [nTitle, setNTitle] = useState("");
  const [nBody, setNBody] = useState("");
  const [nCategory, setNCategory] = useState<StaffNoticeCategory>("duty");
  const [nPriority, setNPriority] = useState<StaffNoticePriority>("normal");
  const [nRelatedLabel, setNRelatedLabel] = useState("");
  const [nTargetScope, setNTargetScope] = useState<"all" | "selected">("selected");
  const [nTargetUserIds, setNTargetUserIds] = useState<string[]>([]);
  const [nTargetRoles, setNTargetRoles] = useState<string[]>([]);
  const [staffSearch, setStaffSearch] = useState("");
  const [nAttachments, setNAttachments] = useState<ModuleAttachment[]>([]);
  const [linkTitleInput, setLinkTitleInput] = useState("");
  const [linkUrlInput, setLinkUrlInput] = useState("");
  const [uploadingFile, setUploadingFile] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadNotices = async () => {
    const token =
      session?.access_token ||
      (await supabase.auth.getSession()).data.session?.access_token;
    if (!token) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const params = new URLSearchParams({ wing: activeWing });
      if (effectiveTargetId) {
        params.set("forUserId", effectiveTargetId);
        params.set("forUserRole", effectiveTargetRole || "");
      }
      const res = await fetch(`/api/staff-notices?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (res.ok) {
        setNotices(Array.isArray(json.notices) ? json.notices : []);
        setStaffOptions(Array.isArray(json.staffOptions) ? json.staffOptions : []);
        setCanManage(Boolean(json.canManage) && !effectiveTargetId);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!session?.access_token) return;
    loadNotices();
  }, [session?.access_token, activeWing, effectiveTargetId, effectiveTargetRole]);

  const handleDownload = async (noticeId: string, att: ModuleAttachment) => {
    setDownloadingId(att.id);
    setFeedback(null);
    try {
      if (att.sourceType === "upload" && att.downloadUrl) {
        const a = document.createElement("a");
        a.href = att.downloadUrl;
        a.download = att.fileName || att.title || "document";
        a.rel = "noopener";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setDownloadingId(null);
        return;
      }

      const {
        data: { session },
      } = await supabase.auth.getSession();
      const res = await fetch(
        `/api/teaching-modules/download?source=notice&moduleId=${encodeURIComponent(
          noticeId
        )}&attId=${encodeURIComponent(att.id)}`,
        {
          headers: session?.access_token
            ? { Authorization: `Bearer ${session.access_token}` }
            : {},
        }
      );

      if (!res.ok) {
        const errJson = await res.json().catch(() => null);
        if (errJson?.fallbackUrl) {
          const a = document.createElement("a");
          a.href = errJson.fallbackUrl;
          a.download = att.fileName || att.title || "document";
          a.rel = "noopener";
          document.body.appendChild(a);
          a.click();
          a.remove();
        }
        if (errJson?.error) {
          setFeedback({ type: "err", text: errJson.error });
        }
        setDownloadingId(null);
        return;
      }

      const blob = await res.blob();
      const disp = res.headers.get("content-disposition") || "";
      const match = disp.match(/filename="?([^";]+)"?/i);
      const fname = match?.[1] || att.fileName || att.title || "document";
      const objUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objUrl;
      link.download = fname;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(objUrl), 5000);
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Download failed." });
    } finally {
      setDownloadingId(null);
    }
  };

  const openComposeModal = () => {
    setEditingNotice(null);
    setNTitle("");
    setNBody("");
    setNCategory("duty");
    setNPriority("normal");
    setNRelatedLabel("");
    setNTargetScope("selected");
    setNTargetUserIds([]);
    setNTargetRoles([]);
    setStaffSearch("");
    setNAttachments([]);
    setLinkTitleInput("");
    setLinkUrlInput("");
    setModalOpen(true);
  };

  const openEditModal = (notice: StaffNotice) => {
    setEditingNotice(notice);
    setNTitle(notice.title);
    setNBody(notice.body);
    setNCategory(notice.category);
    setNPriority(notice.priority);
    setNRelatedLabel(notice.relatedLabel);
    setNTargetScope(notice.targetScope === "selected" ? "selected" : "all");
    setNTargetUserIds([...(notice.targetUserIds || [])]);
    setNTargetRoles([...(notice.targetRoles || [])]);
    setStaffSearch("");
    setNAttachments([...(notice.attachments || [])]);
    setLinkTitleInput("");
    setLinkUrlInput("");
    setModalOpen(true);
  };

  const handleUploadFiles = async (files: FileList | null) => {
    if (!files || !files.length) return;
    setUploadingFile(true);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const noticeId = editingNotice?.id || `sn_${Date.now()}`;
      for (const file of Array.from(files)) {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("noticeId", noticeId);
        fd.append("title", file.name);
        const res = await fetch("/api/staff-notices", {
          method: "POST",
          headers: session?.access_token
            ? { Authorization: `Bearer ${session.access_token}` }
            : {},
          body: fd,
        });
        const json = await res.json();
        if (!res.ok) {
          setFeedback({ type: "err", text: json.error || `Failed to upload ${file.name}.` });
        } else if (json.attachment) {
          setNAttachments((prev) => [...prev, json.attachment]);
        }
      }
    } finally {
      setUploadingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const addDriveLink = () => {
    const raw = linkUrlInput.trim();
    if (!raw) return;
    const normalizedUrl = raw.startsWith("http") ? raw : `https://${raw}`;
    const info = extractGoogleDriveInfo(normalizedUrl);
    const label = linkTitleInput.trim() || info.kindLabel;
    setNAttachments((prev) => [
      ...prev,
      {
        id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title: label,
        sourceType: info.isGoogleDrive ? "gdrive" : "url",
        fileName:
          info.suggestedExtension && !label.includes(".")
            ? `${label}${info.suggestedExtension}`
            : label,
        originalUrl: normalizedUrl,
        driveKind: info.driveKind,
        driveFileId: info.fileId,
        previewUrl: info.previewUrl,
        downloadUrl: info.directDownloadUrl,
        createdAt: new Date().toISOString(),
      },
    ]);
    setLinkUrlInput("");
    setLinkTitleInput("");
  };

  const saveNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nTitle.trim() || !nBody.trim()) return;
    if (
      nTargetScope === "selected" &&
      nTargetUserIds.length === 0 &&
      nTargetRoles.length === 0
    ) {
      setFeedback({
        type: "err",
        text: "Select at least one Staff/Teacher or Role (or switch to All Staff & Teachers).",
      });
      return;
    }

    setSaving(true);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const res = await fetch(`/api/staff-notices?wing=${activeWing}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(session?.access_token
            ? { Authorization: `Bearer ${session.access_token}` }
            : {}),
        },
        body: JSON.stringify({
          action: "save_notice",
          wing: activeWing,
          notice: {
            id: editingNotice?.id,
            title: nTitle.trim(),
            body: nBody.trim(),
            category: nCategory,
            priority: nPriority,
            relatedLabel: nRelatedLabel.trim(),
            targetScope: nTargetScope,
            targetUserIds: nTargetScope === "selected" ? nTargetUserIds : [],
            targetRoles: nTargetScope === "selected" ? nTargetRoles : [],
            attachments: nAttachments,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: json.error || "Failed to send notice." });
      } else {
        setNotices(Array.isArray(json.notices) ? json.notices : []);
        setModalOpen(false);
        setFeedback({
          type: "ok",
          text: editingNotice
            ? `Updated notice "${nTitle.trim()}".`
            : `Sent notice "${nTitle.trim()}" successfully.`,
        });
      }
    } finally {
      setSaving(false);
    }
  };

  const deleteNotice = async (notice: StaffNotice) => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const res = await fetch(`/api/staff-notices?wing=${activeWing}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(session?.access_token
          ? { Authorization: `Bearer ${session.access_token}` }
          : {}),
      },
      body: JSON.stringify({ action: "delete_notice", noticeId: notice.id, wing: activeWing }),
    });
    const json = await res.json();
    if (res.ok && Array.isArray(json.notices)) {
      setNotices(json.notices);
      setFeedback({ type: "ok", text: `Deleted notice "${notice.title}".` });
    }
  };

  const staffNameMap = new Map(staffOptions.map((s) => [s.id, s.full_name]));
  const previewInfo = previewTarget
    ? resolveInlinePreviewUrl(previewTarget.att)
    : null;

  if (!loading && !canManage && notices.length === 0 && compact) {
    return null;
  }

  return (
    <div className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e8eeea] px-4 py-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <Bell size={18} className="text-gold shrink-0" />
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {canManage
                ? `Staff & Teacher Notices / Duty Documents (${notices.length})`
                : `Notices & Documents for Me (${notices.length})`}
            </h2>
            <p className="text-xs text-slate-500">
              {canManage
                ? "Send targeted notices, PDFs, or Google Drive links to selected staff & teachers for their duties, classes, or modules"
                : "Official duty instructions, class updates & attached documents from administration"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadNotices}
            disabled={loading}
            className="btn-secondary py-1.5 px-3 text-xs"
          >
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
          {canManage && (
            <button
              type="button"
              onClick={openComposeModal}
              className="btn py-1.5 px-3.5 text-xs"
            >
              <Plus size={14} /> Send Notice / Document
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={`mx-4 mt-4 sm:mx-6 flex items-center justify-between rounded-xl border px-4 py-2.5 text-xs font-medium ${
            feedback.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.type === "ok" ? (
              <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle size={14} className="text-red-600 shrink-0" />
            )}
            {feedback.text}
          </span>
          <button type="button" onClick={() => setFeedback(null)} className="p-1 opacity-60 hover:opacity-100">
            <X size={13} />
          </button>
        </div>
      )}

      <div className="divide-y divide-[#eef2ef]">
        {notices.map((n) => {
          const recipientNames = n.targetUserIds
            .map((id) => staffNameMap.get(id))
            .filter(Boolean)
            .slice(0, 3);
          return (
            <div key={n.id} className="p-4 sm:px-6 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        n.priority === "urgent"
                          ? "bg-red-100 text-red-700"
                          : n.priority === "important"
                          ? "bg-amber-100 text-amber-800"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {n.priority}
                    </span>
                    <span className="rounded-full bg-mint-soft px-2 py-0.5 text-[10px] font-bold uppercase text-forest">
                      {n.category === "duty"
                        ? "Duty"
                        : n.category === "class"
                        ? "Class / Session"
                        : n.category === "module"
                        ? "Module"
                        : "General"}
                    </span>
                    {n.relatedLabel && (
                      <span className="rounded-full border border-[#dce4df] bg-[#f8faf9] px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                        {n.relatedLabel}
                      </span>
                    )}
                    {canManage && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[10px] font-bold text-indigo-800">
                        <Users size={10} />
                        {n.targetScope === "all"
                          ? "All Staff & Teachers"
                          : `${n.targetUserIds.length} Staff${
                              n.targetRoles.length ? ` · ${n.targetRoles.length} Role` : ""
                            }`}
                      </span>
                    )}
                  </div>
                  <h3 className="font-bold text-sm text-slate-900 break-words [overflow-wrap:anywhere]">{n.title}</h3>
                  <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line break-words [overflow-wrap:anywhere]">
                    {n.body}
                  </p>
                  {canManage && n.targetScope === "selected" && recipientNames.length > 0 && (
                    <div className="text-[11px] text-slate-500">
                      To: {recipientNames.join(", ")}
                      {n.targetUserIds.length > 3
                        ? ` +${n.targetUserIds.length - 3} more`
                        : ""}
                    </div>
                  )}
                  <div className="font-mono text-[10px] text-slate-400">
                    {formatIstDateTime12h(n.createdAt, true)} IST
                    {n.createdByName ? ` · ${n.createdByName}` : ""}
                  </div>
                </div>

                {canManage && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditModal(n)}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-amber-50 hover:text-amber-700"
                      title="Edit Notice"
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteNotice(n)}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                      title="Delete Notice"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                )}
              </div>

              {n.attachments && n.attachments.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  {n.attachments.map((att) => {
                    const badge = getAttachmentBadge(att);
                    const BIcon = badge.Icon;
                    const isDl = downloadingId === att.id;
                    return (
                      <div
                        key={att.id}
                        className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-xl border border-[#dce4df] bg-[#f9fbfa] px-3 py-2 min-w-0"
                      >
                        <div className="flex items-center gap-2 min-w-0 w-full sm:w-auto sm:flex-1">
                          <span
                            className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold shrink-0 ${badge.cls}`}
                          >
                            <BIcon size={11} /> {badge.label}
                          </span>
                          <span className="text-xs font-semibold text-slate-800 break-words [overflow-wrap:anywhere]">
                            {att.title}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 sm:flex sm:items-center gap-1.5 w-full sm:w-auto shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setPreviewLoading(true);
                              setPreviewTarget({
                                noticeTitle: n.title,
                                noticeId: n.id,
                                att,
                              });
                            }}
                            className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#d6e2dc] bg-white px-2.5 py-1 text-[11px] font-semibold text-forest hover:bg-mint-soft"
                          >
                            <Eye size={12} /> Preview
                          </button>
                          {att.driveKind !== "gdrive_folder" && (
                            <button
                              type="button"
                              disabled={isDl}
                              onClick={() => handleDownload(n.id, att)}
                              className="inline-flex items-center justify-center gap-1 rounded-lg bg-forest px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#103b32] disabled:opacity-60"
                            >
                              {isDl ? (
                                <Loader2 size={12} className="animate-spin" />
                              ) : (
                                <Download size={12} />
                              )}
                              Download
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}

        {!loading && notices.length === 0 && (
          <div className="py-8 px-4 text-center text-sm text-slate-400">
            {canManage
              ? "No staff or teacher notices sent yet. Click \"Send Notice / Document\" to target specific staff or teachers."
              : "No notices or duty documents assigned to you."}
          </div>
        )}
      </div>

      {/* Document Preview Modal */}
      {previewTarget && previewInfo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2 sm:p-4 backdrop-blur-sm">
          <div className="card w-full max-w-5xl h-[90dvh] flex flex-col overflow-hidden shadow-2xl">
            <div className="flex flex-wrap shrink-0 items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 sm:px-6">
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-wider text-gold truncate">
                  {previewTarget.noticeTitle}
                </div>
                <h3 className="font-bold text-sm sm:text-base text-slate-900 truncate">
                  {previewTarget.att.title}
                </h3>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {previewTarget.att.driveKind !== "gdrive_folder" && (
                  <button
                    type="button"
                    disabled={downloadingId === previewTarget.att.id}
                    onClick={() => handleDownload(previewTarget.noticeId, previewTarget.att)}
                    className="btn py-1.5 px-3 text-xs"
                  >
                    <Download size={13} /> Download File
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewTarget(null)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                >
                  <X size={18} />
                </button>
              </div>
            </div>
            <div className="relative flex-1 min-h-0 bg-slate-100">
              {previewLoading && (
                <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-slate-100/80">
                  <Loader2 size={22} className="animate-spin text-forest" />
                </div>
              )}
              {previewInfo.kind === "image" ? (
                <div className="flex h-full w-full items-center justify-center overflow-auto p-4">
                  <img
                    src={previewInfo.url}
                    alt={previewTarget.att.title}
                    onLoad={() => setPreviewLoading(false)}
                    className="max-h-full max-w-full rounded-xl object-contain shadow-lg"
                  />
                </div>
              ) : (
                <iframe
                  src={previewInfo.url}
                  title={previewTarget.att.title}
                  onLoad={() => setPreviewLoading(false)}
                  className="h-full w-full border-0 bg-white"
                  allow="autoplay"
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Compose / Edit Staff Notice Modal */}
      {modalOpen && canManage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4 backdrop-blur-sm">
          <form
            onSubmit={saveNotice}
            className="card my-auto w-full max-w-2xl max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {editingNotice
                    ? "Edit Staff / Teacher Notice"
                    : "Send Notice & Documents to Staff / Teachers"}
                </h2>
                <p className="text-xs text-slate-500">
                  Delivered immediately to selected staff/teachers in Dashboard, My Duties &amp; Classes, and Teaching Modules
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="block text-xs font-semibold text-slate-700">
                  Category
                  <select
                    className="input mt-1.5"
                    value={nCategory}
                    onChange={(e) => setNCategory(e.target.value as StaffNoticeCategory)}
                  >
                    <option value="duty">Duty Instruction</option>
                    <option value="class">Class / Session</option>
                    <option value="module">Teaching Module</option>
                    <option value="general">General Staff Notice</option>
                  </select>
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  Priority
                  <select
                    className="input mt-1.5"
                    value={nPriority}
                    onChange={(e) => setNPriority(e.target.value as StaffNoticePriority)}
                  >
                    <option value="normal">Normal</option>
                    <option value="important">Important</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  Duty / Class Tag (optional)
                  <input
                    className="input mt-1.5"
                    value={nRelatedLabel}
                    onChange={(e) => setNRelatedLabel(e.target.value)}
                    placeholder="e.g. Day 2 · Classroom 1"
                  />
                </label>
              </div>

              <label className="block text-xs font-semibold text-slate-700">
                Notice Title <span className="text-red-500">*</span>
                <input
                  required
                  className="input mt-1.5"
                  value={nTitle}
                  onChange={(e) => setNTitle(e.target.value)}
                  placeholder="e.g. Lesson Plan & Duty Instructions for Teaching Session"
                />
              </label>

              <label className="block text-xs font-semibold text-slate-700">
                Message / Instructions <span className="text-red-500">*</span>
                <textarea
                  required
                  rows={3}
                  className="input mt-1.5"
                  value={nBody}
                  onChange={(e) => setNBody(e.target.value)}
                  placeholder="Write instructions for assigned teachers, mentors, or duty staff..."
                />
              </label>

              {/* Target Staff / Teachers */}
              <div className="rounded-2xl border border-[#dce4df] bg-[#f8faf9] p-4 space-y-3">
                <div className="text-xs font-bold text-slate-900">
                  Recipients (Selected Staff / Teachers or All)
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { key: "selected" as const, label: "Selected Staff / Teachers & Roles" },
                    { key: "all" as const, label: "All Staff & Teachers" },
                  ].map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setNTargetScope(opt.key)}
                      className={`rounded-xl border py-2 px-3 text-xs font-bold transition ${
                        nTargetScope === opt.key
                          ? "border-forest bg-mint-soft text-forest"
                          : "border-[#dce4df] bg-white text-slate-600"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {nTargetScope === "selected" && (
                  <div className="space-y-3 pt-1">
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { value: "teacher", label: "Teacher" },
                        { value: "team_mentor", label: "Team Mentor" },
                        { value: "academic", label: "Academic" },
                        { value: "invigilator", label: "Invigilator" },
                        { value: "viva_desk", label: "Viva Desk" },
                        { value: "registration", label: "Counter Staff" },
                      ].map((r) => {
                        const active = nTargetRoles.includes(r.value);
                        return (
                          <button
                            key={r.value}
                            type="button"
                            onClick={() =>
                              setNTargetRoles((prev) =>
                                prev.includes(r.value)
                                  ? prev.filter((x) => x !== r.value)
                                  : [...prev, r.value]
                              )
                            }
                            className={`rounded-full px-2.5 py-1 text-[11px] font-semibold border transition ${
                              active
                                ? "border-forest bg-forest text-white"
                                : "border-[#dce4df] bg-white text-slate-700 hover:bg-mint-soft"
                            }`}
                          >
                            {r.label}
                          </button>
                        );
                      })}
                    </div>

                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="text-[11px] font-semibold text-slate-700">
                          Select Specific Staff / Teachers ({nTargetUserIds.length} selected)
                        </span>
                        <input
                          type="text"
                          value={staffSearch}
                          onChange={(e) => setStaffSearch(e.target.value)}
                          placeholder="Search name or role..."
                          className="rounded-full border border-[#d6e0da] bg-white px-3 py-1 text-[11px] outline-none w-44"
                        />
                      </div>
                      <div className="max-h-36 overflow-y-auto rounded-xl border border-[#dce4df] bg-white divide-y divide-[#eef2ef]">
                        {staffOptions
                          .filter((u) => {
                            const q = staffSearch.trim().toLowerCase();
                            if (!q) return true;
                            return (
                              u.full_name.toLowerCase().includes(q) ||
                              u.role.toLowerCase().includes(q)
                            );
                          })
                          .map((u) => {
                            const checked = nTargetUserIds.includes(u.id);
                            return (
                              <button
                                key={u.id}
                                type="button"
                                onClick={() =>
                                  setNTargetUserIds((prev) =>
                                    prev.includes(u.id)
                                      ? prev.filter((x) => x !== u.id)
                                      : [...prev, u.id]
                                  )
                                }
                                className={`flex w-full items-center justify-between px-3 py-2 text-left text-xs transition ${
                                  checked
                                    ? "bg-mint-soft text-forest font-semibold"
                                    : "hover:bg-slate-50 text-slate-700"
                                }`}
                              >
                                <span>
                                  {u.full_name}{" "}
                                  <span className="text-[10px] opacity-70 capitalize">
                                    ({u.role.replaceAll("_", " ")})
                                  </span>
                                </span>
                                {checked && <Check size={14} className="text-forest shrink-0" />}
                              </button>
                            );
                          })}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Attach PDF / Docs / Google Drive Link */}
              <div className="rounded-2xl border border-[#dce4df] bg-[#f8faf9] p-4 space-y-3">
                <div className="text-xs font-bold text-slate-900">
                  Attach PDF / Document / Google Drive Link (optional)
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.csv,.png,.jpg,.jpeg,.webp"
                  onChange={(e) => handleUploadFiles(e.target.files)}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingFile}
                  onClick={() => fileInputRef.current?.click()}
                  className="btn-secondary text-xs"
                >
                  {uploadingFile ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                  {uploadingFile ? "Uploading..." : "Upload PDF / Document (Max 25 MB)"}
                </button>

                <div className="grid gap-2 sm:grid-cols-5">
                  <input
                    className="input py-1.5 text-xs sm:col-span-2"
                    value={linkTitleInput}
                    onChange={(e) => setLinkTitleInput(e.target.value)}
                    placeholder="Document label"
                  />
                  <input
                    className="input py-1.5 text-xs sm:col-span-2"
                    value={linkUrlInput}
                    onChange={(e) => setLinkUrlInput(e.target.value)}
                    placeholder="Paste Google Drive link..."
                  />
                  <button
                    type="button"
                    disabled={!linkUrlInput.trim()}
                    onClick={addDriveLink}
                    className="btn py-1.5 px-3 text-xs justify-center"
                  >
                    <Plus size={13} /> Add
                  </button>
                </div>

                {nAttachments.length > 0 && (
                  <div className="space-y-1.5">
                    {nAttachments.map((att) => {
                      const badge = getAttachmentBadge(att);
                      return (
                        <div
                          key={att.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-[#e3eae6] bg-white px-3 py-2 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold border ${badge.cls}`}>
                              {badge.label}
                            </span>
                            <span className="font-semibold text-slate-800 truncate">{att.title}</span>
                            {att.fileSize ? (
                              <span className="text-[10px] text-slate-400 shrink-0">
                                ({formatBytes(att.fileSize)})
                              </span>
                            ) : null}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setNAttachments((prev) => prev.filter((x) => x.id !== att.id))
                            }
                            className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="flex shrink-0 justify-end gap-2.5 border-t border-slate-100 bg-[#f9fbfa] px-6 py-4">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setModalOpen(false)}
              >
                Cancel
              </button>
              <button type="submit" disabled={saving || uploadingFile} className="btn">
                <Send size={14} />
                {saving ? "Sending..." : editingNotice ? "Update Notice" : "Send Notice"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
