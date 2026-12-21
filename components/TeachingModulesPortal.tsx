"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/Providers";
import {
  extractGoogleDriveInfo,
  formatBytes,
  isImageFile,
  isOfficeFile,
  type ModuleAttachment,
  type TeachingModule,
} from "@/lib/teachingModules";
import {
  BookOpen,
  Plus,
  Search,
  Eye,
  Download,
  Pencil,
  Trash2,
  X,
  Upload,
  Link2,
  FileText,
  Image as ImageIcon,
  FileSpreadsheet,
  Presentation,
  FolderOpen,
  CheckCircle2,
  AlertCircle,
  Loader2,
  RefreshCw,
  EyeOff,
  Users,
  Check,
} from "lucide-react";

export type StaffRecipientOption = {
  id: string;
  full_name: string;
  email?: string | null;
  role: string;
};

type Props = {
  compact?: boolean;
  title?: string;
  subtitle?: string;
  forUserId?: string;
  forUserRole?: string;
};

export function getAttachmentBadge(att: ModuleAttachment) {
  if (att.sourceType === "gdrive") {
    if (att.driveKind === "gdoc") {
      return { label: "GOOGLE DOC", cls: "bg-blue-50 text-blue-800 border-blue-200", Icon: FileText };
    }
    if (att.driveKind === "gslides") {
      return { label: "GOOGLE SLIDES", cls: "bg-amber-50 text-amber-800 border-amber-200", Icon: Presentation };
    }
    if (att.driveKind === "gsheets") {
      return { label: "GOOGLE SHEET", cls: "bg-emerald-50 text-emerald-800 border-emerald-200", Icon: FileSpreadsheet };
    }
    if (att.driveKind === "gdrive_folder") {
      return { label: "DRIVE FOLDER", cls: "bg-purple-50 text-purple-800 border-purple-200", Icon: FolderOpen };
    }
    return { label: "GOOGLE DRIVE", cls: "bg-sky-50 text-sky-800 border-sky-200", Icon: Link2 };
  }
  if (isImageFile(att.fileName, att.mimeType)) {
    return { label: "IMAGE", cls: "bg-pink-50 text-pink-800 border-pink-200", Icon: ImageIcon };
  }
  if (isOfficeFile(att.fileName, att.mimeType)) {
    return { label: "DOCUMENT", cls: "bg-indigo-50 text-indigo-800 border-indigo-200", Icon: FileText };
  }
  if ((att.fileName || "").toLowerCase().endsWith(".pdf") || att.mimeType === "application/pdf") {
    return { label: "PDF", cls: "bg-rose-50 text-rose-800 border-rose-200", Icon: FileText };
  }
  return { label: "FILE", cls: "bg-slate-100 text-slate-700 border-slate-200", Icon: FileText };
}

export function resolveInlinePreviewUrl(att: ModuleAttachment): {
  kind: "image" | "iframe";
  url: string;
  hint?: string;
} {
  if (att.sourceType === "upload") {
    const raw = att.previewUrl || "";
    if (isImageFile(att.fileName, att.mimeType)) {
      return { kind: "image", url: raw };
    }
    if (isOfficeFile(att.fileName, att.mimeType) && raw) {
      return {
        kind: "iframe",
        url: `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(raw)}`,
        hint: "Preview rendered via Office Online Viewer. Click Download anytime for an offline copy.",
      };
    }
    return { kind: "iframe", url: raw };
  }

  const info = extractGoogleDriveInfo(att.originalUrl || "");
  if (info.isGoogleDrive) {
    return {
      kind: "iframe",
      url: info.previewUrl,
      hint: "Embedded preview from Google Drive — view or click Download directly without leaving this portal.",
    };
  }
  if (isImageFile(att.fileName || att.originalUrl, att.mimeType)) {
    return { kind: "image", url: att.originalUrl || "" };
  }
  return { kind: "iframe", url: info.previewUrl || att.originalUrl || "" };
}

export function TeachingModulesPortal({
  compact = false,
  title = "Teaching Modules & Study Materials",
  subtitle = "Download or preview PDFs, documents, and shared Google Drive resources directly inside the portal",
  forUserId,
  forUserRole,
}: Props) {
  const { session, activeWing, profile, isViewingAsUser } = useAuth();
  const effectiveTargetId = forUserId || (isViewingAsUser ? profile?.id : undefined);
  const effectiveTargetRole = forUserRole || (isViewingAsUser ? profile?.role : undefined);
  const [modules, setModules] = useState<TeachingModule[]>([]);
  const [staffOptions, setStaffOptions] = useState<StaffRecipientOption[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [search, setSearch] = useState("");
  const [subjectFilter, setSubjectFilter] = useState("all");

  // Preview Modal
  const [previewTarget, setPreviewTarget] = useState<{
    modTitle: string;
    modId: string;
    att: ModuleAttachment;
  } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  // Add / Edit Module Modal (Admin)
  const [modalOpen, setModalOpen] = useState(false);
  const [editingMod, setEditingMod] = useState<TeachingModule | null>(null);
  const [mTitle, setMTitle] = useState("");
  const [mSubject, setMSubject] = useState("");
  const [mSessionLabel, setMSessionLabel] = useState("");
  const [mDescription, setMDescription] = useState("");
  const [mPublished, setMPublished] = useState(true);
  const [mTargetScope, setMTargetScope] = useState<"all" | "selected">("all");
  const [mTargetUserIds, setMTargetUserIds] = useState<string[]>([]);
  const [mTargetRoles, setMTargetRoles] = useState<string[]>([]);
  const [staffSearch, setStaffSearch] = useState("");
  const [mAttachments, setMAttachments] = useState<ModuleAttachment[]>([]);
  const [linkUrlInput, setLinkUrlInput] = useState("");
  const [linkTitleInput, setLinkTitleInput] = useState("");
  const [uploadingFile, setUploadingFile] = useState(false);
  const [savingMod, setSavingMod] = useState(false);
  const [deletingModId, setDeletingModId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadModules = async () => {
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
      const res = await fetch(`/api/teaching-modules?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: json.error || "Unable to load teaching modules." });
      } else {
        setModules(Array.isArray(json.modules) ? json.modules : []);
        setStaffOptions(Array.isArray(json.staffOptions) ? json.staffOptions : []);
        setCanManage(Boolean(json.canManage) && !effectiveTargetId);
      }
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Failed to load teaching modules." });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!session?.access_token) return;
    loadModules();
  }, [session?.access_token, activeWing, effectiveTargetId, effectiveTargetRole]);

  const subjectOptions = useMemo(
    () =>
      Array.from(
        new Set(modules.map((m) => m.subject.trim()).filter(Boolean))
      ).sort((a, b) => a.localeCompare(b)),
    [modules]
  );

  const filteredModules = useMemo(() => {
    const q = search.trim().toLowerCase();
    return modules.filter((m) => {
      if (subjectFilter !== "all" && m.subject.trim() !== subjectFilter) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.subject.toLowerCase().includes(q) ||
        m.sessionLabel.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q) ||
        m.attachments.some(
          (a) =>
            a.title.toLowerCase().includes(q) || a.fileName.toLowerCase().includes(q)
        )
      );
    });
  }, [modules, search, subjectFilter]);

  const handleDownload = async (moduleId: string, att: ModuleAttachment) => {
    setDownloadingId(att.id);
    setFeedback(null);
    try {
      // Uploaded file with signed URL downloads natively in one click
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

      // Google Drive / external link: fetch through portal download proxy to download directly without opening Drive UI
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const res = await fetch(
        `/api/teaching-modules/download?moduleId=${encodeURIComponent(
          moduleId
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
          // Fallback triggers direct Drive uc?export=download if server-side fetch was blocked
          const a = document.createElement("a");
          a.href = errJson.fallbackUrl;
          a.download = att.fileName || att.title || "document";
          a.rel = "noopener";
          document.body.appendChild(a);
          a.click();
          a.remove();
          if (errJson?.error) {
            setFeedback({ type: "err", text: errJson.error });
          }
        } else {
          setFeedback({ type: "err", text: errJson?.error || "Download failed." });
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
      setFeedback({ type: "err", text: err?.message || "Failed to download file." });
    } finally {
      setDownloadingId(null);
    }
  };

  const openCreateModal = () => {
    setEditingMod(null);
    setMTitle("");
    setMSubject("");
    setMSessionLabel("");
    setMDescription("");
    setMPublished(true);
    setMTargetScope("all");
    setMTargetUserIds([]);
    setMTargetRoles([]);
    setStaffSearch("");
    setMAttachments([]);
    setLinkUrlInput("");
    setLinkTitleInput("");
    setModalOpen(true);
  };

  const openEditModal = (mod: TeachingModule) => {
    setEditingMod(mod);
    setMTitle(mod.title);
    setMSubject(mod.subject);
    setMSessionLabel(mod.sessionLabel);
    setMDescription(mod.description);
    setMPublished(mod.published !== false);
    setMTargetScope(mod.targetScope === "selected" ? "selected" : "all");
    setMTargetUserIds([...(mod.targetUserIds || [])]);
    setMTargetRoles([...(mod.targetRoles || [])]);
    setStaffSearch("");
    setMAttachments([...(mod.attachments || [])]);
    setLinkUrlInput("");
    setLinkTitleInput("");
    setModalOpen(true);
  };

  const addDriveOrLinkAttachment = () => {
    const raw = linkUrlInput.trim();
    if (!raw) return;
    const normalizedUrl = raw.startsWith("http") ? raw : `https://${raw}`;
    const info = extractGoogleDriveInfo(normalizedUrl);
    const label = linkTitleInput.trim() || info.kindLabel;
    const newAtt: ModuleAttachment = {
      id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: label,
      sourceType: info.isGoogleDrive ? "gdrive" : "url",
      fileName: info.suggestedExtension && !label.includes(".")
        ? `${label}${info.suggestedExtension}`
        : label,
      originalUrl: normalizedUrl,
      driveKind: info.driveKind,
      driveFileId: info.fileId,
      previewUrl: info.previewUrl,
      downloadUrl: info.directDownloadUrl,
      createdAt: new Date().toISOString(),
    };
    setMAttachments((prev) => [...prev, newAtt]);
    setLinkUrlInput("");
    setLinkTitleInput("");
  };

  const handleUploadFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadingFile(true);
    setFeedback(null);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const folderId = editingMod?.id || `mod_${Date.now()}`;
      for (const file of Array.from(files)) {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("moduleId", folderId);
        fd.append("title", file.name);
        const res = await fetch(`/api/teaching-modules?wing=${activeWing}`, {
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
          setMAttachments((prev) => [...prev, json.attachment]);
        }
      }
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Upload failed." });
    } finally {
      setUploadingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const saveModule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mTitle.trim()) return;
    setSavingMod(true);
    setFeedback(null);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const res = await fetch(`/api/teaching-modules?wing=${activeWing}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(session?.access_token
            ? { Authorization: `Bearer ${session.access_token}` }
            : {}),
        },
        body: JSON.stringify({
          action: "save_module",
          wing: activeWing,
          module: {
            id: editingMod?.id,
            title: mTitle.trim(),
            subject: mSubject.trim(),
            sessionLabel: mSessionLabel.trim(),
            description: mDescription.trim(),
            published: mPublished,
            targetScope: mTargetScope,
            targetUserIds: mTargetScope === "selected" ? mTargetUserIds : [],
            targetRoles: mTargetScope === "selected" ? mTargetRoles : [],
            attachments: mAttachments,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: json.error || "Failed to save module." });
      } else {
        setModules(Array.isArray(json.modules) ? json.modules : []);
        setModalOpen(false);
        setFeedback({
          type: "ok",
          text: editingMod
            ? `Updated teaching module "${mTitle.trim()}".`
            : `Published teaching module "${mTitle.trim()}" for teachers.`,
        });
      }
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Failed to save module." });
    } finally {
      setSavingMod(false);
    }
  };

  const togglePublishModule = async (mod: TeachingModule) => {
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const res = await fetch(`/api/teaching-modules?wing=${activeWing}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(session?.access_token
            ? { Authorization: `Bearer ${session.access_token}` }
            : {}),
        },
        body: JSON.stringify({ action: "toggle_publish", moduleId: mod.id, wing: activeWing }),
      });
      const json = await res.json();
      if (res.ok && Array.isArray(json.modules)) {
        setModules(json.modules);
      }
    } catch {
      // Ignore
    }
  };

  const deleteModule = async (mod: TeachingModule) => {
    setDeletingModId(mod.id);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const res = await fetch(`/api/teaching-modules?wing=${activeWing}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(session?.access_token
            ? { Authorization: `Bearer ${session.access_token}` }
            : {}),
        },
        body: JSON.stringify({ action: "delete_module", moduleId: mod.id, wing: activeWing }),
      });
      const json = await res.json();
      if (res.ok && Array.isArray(json.modules)) {
        setModules(json.modules);
        setFeedback({ type: "ok", text: `Deleted teaching module "${mod.title}".` });
      }
    } finally {
      setDeletingModId(null);
    }
  };

  const parsedLinkPreview = linkUrlInput.trim()
    ? extractGoogleDriveInfo(linkUrlInput.trim())
    : null;

  const previewInfo = previewTarget
    ? resolveInlinePreviewUrl(previewTarget.att)
    : null;

  return (
    <div className={compact ? "card overflow-hidden min-w-0" : "space-y-5 min-w-0"}>
      {/* Header */}
      <div
        className={
          compact
            ? "flex flex-wrap items-center justify-between gap-3 border-b border-[#e8eeea] px-4 py-4 sm:px-6"
            : "flex flex-wrap items-end justify-between gap-4"
        }
      >
        <div className="flex items-start gap-2.5">
          {compact && <BookOpen size={18} className="text-forest mt-0.5 shrink-0" />}
          <div>
            {!compact && (
              <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-gold">
                Academic Resources
              </div>
            )}
            <h2
              className={
                compact
                  ? "text-base font-bold text-slate-900"
                  : "mt-1 font-serif text-3xl sm:text-4xl tracking-tight text-slate-900"
              }
            >
              {title} {compact ? `(${modules.length})` : ""}
            </h2>
            <p className={compact ? "text-xs text-slate-500" : "mt-1.5 text-sm text-slate-500"}>
              {subtitle}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadModules}
            disabled={loading}
            className="btn-secondary py-1.5 px-3 text-xs"
          >
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
          {canManage && (
            <button
              type="button"
              onClick={openCreateModal}
              className="btn py-1.5 px-3.5 text-xs"
            >
              <Plus size={14} /> Add Teaching Module
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={`${compact ? "mx-4 mt-4 sm:mx-6" : ""} flex items-center justify-between rounded-xl border px-4 py-3 text-xs sm:text-sm font-medium ${
            feedback.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.type === "ok" ? (
              <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle size={15} className="text-red-600 shrink-0" />
            )}
            {feedback.text}
          </span>
          <button type="button" onClick={() => setFeedback(null)} className="p-1 opacity-60 hover:opacity-100">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Search & Subject Filters */}
      {(modules.length > 0 || !compact) && (
        <div
          className={
            compact
              ? "flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 border-b border-[#eef2ef] bg-[#f9fbfa] px-4 py-2.5 sm:px-6"
              : "card flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-4 py-3 sm:px-5 sm:py-3.5"
          }
        >
          <div className="flex w-full sm:w-auto sm:flex-1 items-center gap-2 min-w-0">
            <Search size={15} className="text-slate-400 shrink-0" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search modules, topics, or attached files..."
              className="w-full bg-transparent text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 outline-none"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {subjectOptions.length > 0 && (
              <select
                value={subjectFilter}
                onChange={(e) => setSubjectFilter(e.target.value)}
                className="rounded-xl border border-[#dce4df] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 outline-none"
              >
                <option value="all">All Subjects</option>
                {subjectOptions.map((sub) => (
                  <option key={sub} value={sub}>
                    {sub}
                  </option>
                ))}
              </select>
            )}
            <span className="rounded-full bg-mint-soft px-3 py-1 text-xs font-semibold text-forest">
              {filteredModules.length} module{filteredModules.length === 1 ? "" : "s"}
            </span>
          </div>
        </div>
      )}

      {/* Modules Grid / List */}
      <div className={compact ? "p-3.5 sm:p-6 space-y-4 min-w-0" : "grid grid-cols-1 gap-4 lg:grid-cols-2 min-w-0"}>
        {filteredModules.map((mod) => (
          <div
            key={mod.id}
            className={`${
              compact
                ? "min-w-0 overflow-hidden rounded-2xl border border-[#e3eae6] bg-[#fbfdfc] p-3.5 sm:p-4 space-y-3"
                : "card min-w-0 overflow-hidden p-4 sm:p-5 space-y-3"
            }`}
          >
            <div className="flex items-start justify-between gap-2 min-w-0">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  {mod.subject && (
                    <span className="rounded-full bg-mint-soft px-2.5 py-0.5 text-[10px] font-bold uppercase text-forest">
                      {mod.subject}
                    </span>
                  )}
                  {mod.sessionLabel && (
                    <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[10px] font-bold uppercase text-amber-800">
                      {mod.sessionLabel}
                    </span>
                  )}
                  {canManage && !mod.published && (
                    <span className="rounded-full bg-slate-100 border border-slate-200 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-500">
                      Hidden Draft
                    </span>
                  )}
                  {canManage && mod.targetScope === "selected" && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[10px] font-bold uppercase text-indigo-800">
                      <Users size={10} /> Targeted ({mod.targetUserIds.length} Staff
                      {mod.targetRoles.length > 0 ? ` · ${mod.targetRoles.length} Role` : ""})
                    </span>
                  )}
                </div>
                <h3 className="font-bold text-sm sm:text-base text-slate-900 uppercase break-words [overflow-wrap:anywhere]">
                  {mod.title}
                </h3>
                {mod.description && (
                  <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line break-words [overflow-wrap:anywhere]">
                    {mod.description}
                  </p>
                )}
              </div>

              {canManage && (
                <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
                  <button
                    type="button"
                    title={mod.published ? "Hide from Teachers" : "Publish to Teachers"}
                    onClick={() => togglePublishModule(mod)}
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                  >
                    {mod.published ? <Eye size={15} className="text-emerald-700" /> : <EyeOff size={15} />}
                  </button>
                  <button
                    type="button"
                    title="Edit Module"
                    onClick={() => openEditModal(mod)}
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-amber-50 hover:text-amber-700"
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    type="button"
                    title="Delete Module"
                    disabled={deletingModId === mod.id}
                    onClick={() => deleteModule(mod)}
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              )}
            </div>

            {/* Attachments */}
            <div className="space-y-2 pt-1 min-w-0">
              {mod.attachments.map((att) => {
                const badge = getAttachmentBadge(att);
                const BIcon = badge.Icon;
                const isDl = downloadingId === att.id;
                return (
                  <div
                    key={att.id}
                    className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 rounded-xl border border-[#dce4df] bg-white px-3 sm:px-3.5 py-2.5 min-w-0"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 w-full sm:w-auto sm:flex-1">
                      <span
                        className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold shrink-0 ${badge.cls}`}
                      >
                        <BIcon size={12} /> {badge.label}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-slate-900 break-words [overflow-wrap:anywhere]">
                          {att.title}
                        </div>
                        <div className="text-[10px] text-slate-400 break-words [overflow-wrap:anywhere]">
                          {att.sourceType === "upload"
                            ? `${att.fileName}${att.fileSize ? ` · ${formatBytes(att.fileSize)}` : ""}`
                            : "In-portal preview & direct download"}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:flex sm:items-center gap-1.5 w-full sm:w-auto shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewLoading(true);
                          setPreviewTarget({ modTitle: mod.title, modId: mod.id, att });
                        }}
                        className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#d6e2dc] bg-[#f8faf9] px-2.5 py-1.5 text-xs font-semibold text-forest hover:bg-mint-soft transition"
                      >
                        <Eye size={13} /> Preview
                      </button>
                      {att.driveKind !== "gdrive_folder" && (
                        <button
                          type="button"
                          disabled={isDl}
                          onClick={() => handleDownload(mod.id, att)}
                          className="inline-flex items-center justify-center gap-1 rounded-lg bg-forest px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#103b32] disabled:opacity-60 transition"
                        >
                          {isDl ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
                          {isDl ? "Downloading..." : "Download"}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
              {!mod.attachments.length && (
                <div className="rounded-xl border border-dashed border-slate-200 px-3 py-2.5 text-xs text-slate-400">
                  No PDF or document files attached to this module yet.
                </div>
              )}
            </div>
          </div>
        ))}

        {!loading && filteredModules.length === 0 && (
          <div className={compact ? "py-8 text-center text-sm text-slate-400" : "card py-12 text-center text-sm text-slate-400 lg:col-span-2"}>
            {canManage
              ? "No teaching modules published yet. Click \"Add Teaching Module\" to upload PDFs/documents or paste Google Drive links for teachers."
              : "No teaching modules have been published by administration yet."}
          </div>
        )}
      </div>

      {/* In-Portal Document & Google Drive Preview Modal */}
      {previewTarget && previewInfo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2 sm:p-4 backdrop-blur-sm">
          <div className="card w-full max-w-5xl h-[90dvh] flex flex-col overflow-hidden shadow-2xl">
            <div className="flex flex-wrap shrink-0 items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 sm:px-6">
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-wider text-gold truncate">
                  {previewTarget.modTitle}
                </div>
                <h3 className="font-bold text-sm sm:text-base text-slate-900 truncate">
                  {previewTarget.att.title}
                </h3>
                {previewInfo.hint && (
                  <p className="text-[11px] text-slate-500 hidden sm:block">
                    {previewInfo.hint}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {previewTarget.att.driveKind !== "gdrive_folder" && (
                  <button
                    type="button"
                    disabled={downloadingId === previewTarget.att.id}
                    onClick={() => handleDownload(previewTarget.modId, previewTarget.att)}
                    className="btn py-1.5 px-3 text-xs"
                  >
                    {downloadingId === previewTarget.att.id ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Download size={13} />
                    )}
                    Download File
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewTarget(null)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                  title="Close preview"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="relative flex-1 min-h-0 bg-slate-100">
              {previewLoading && (
                <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-slate-100/80 text-xs font-semibold text-slate-600">
                  <Loader2 size={22} className="animate-spin text-forest" />
                  Loading document preview...
                </div>
              )}

              {!previewInfo.url ? (
                <div className="flex h-full items-center justify-center p-6 text-sm text-slate-500">
                  Preview URL is unavailable. Use Download File instead.
                </div>
              ) : previewInfo.kind === "image" ? (
                <div className="flex h-full w-full items-center justify-center overflow-auto p-4">
                  <img
                    src={previewInfo.url}
                    alt={previewTarget.att.title}
                    onLoad={() => setPreviewLoading(false)}
                    onError={() => setPreviewLoading(false)}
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

      {/* Admin Add / Edit Teaching Module Modal */}
      {modalOpen && canManage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4 backdrop-blur-sm">
          <form
            onSubmit={saveModule}
            className="card my-auto w-full max-w-2xl max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {editingMod ? "Edit Teaching Module" : "Add Teaching Module"}
                </h2>
                <p className="text-xs text-slate-500">
                  Attach PDFs/documents or paste Google Drive links — teachers can preview and download directly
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
              <label className="block text-xs font-semibold text-slate-700">
                Module Title <span className="text-red-500">*</span>
                <input
                  required
                  className="input mt-1.5"
                  value={mTitle}
                  onChange={(e) => setMTitle(e.target.value)}
                  placeholder="e.g. Module 1 — Integrated Studies Handbook"
                />
              </label>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Subject / Category
                  <input
                    className="input mt-1.5"
                    value={mSubject}
                    onChange={(e) => setMSubject(e.target.value)}
                    placeholder="e.g. Mathematics / English / Pedagogy"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  Session / Day Tag (optional)
                  <input
                    className="input mt-1.5"
                    value={mSessionLabel}
                    onChange={(e) => setMSessionLabel(e.target.value)}
                    placeholder="e.g. Day 2 · Teaching Session"
                  />
                </label>
              </div>

              <label className="block text-xs font-semibold text-slate-700">
                Teaching Guide / Notes for Teachers (optional)
                <textarea
                  rows={2}
                  className="input mt-1.5"
                  value={mDescription}
                  onChange={(e) => setMDescription(e.target.value)}
                  placeholder="Key objectives, classroom instructions, or points to cover"
                />
              </label>

              {/* Attachments Manager */}
              <div className="rounded-2xl border border-[#dce4df] bg-[#f8faf9] p-4 space-y-3">
                <div className="text-xs font-bold text-slate-900">
                  Attachments (PDF, Documents, or Google Drive Links)
                </div>

                {/* Upload PDF/Document from Device */}
                <div className="flex flex-wrap items-center gap-2">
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
                    {uploadingFile ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <Upload size={14} />
                    )}
                    {uploadingFile ? "Uploading..." : "Upload PDF / Document / Image (Max 25 MB)"}
                  </button>
                </div>

                {/* Paste Google Drive Link */}
                <div className="rounded-xl border border-[#dce4df] bg-white p-3 space-y-2">
                  <div className="text-[11px] font-bold text-slate-700">
                    Or Paste Google Drive / Document Link
                  </div>
                  <div className="grid gap-2 sm:grid-cols-5">
                    <input
                      className="input py-1.5 text-xs sm:col-span-2"
                      value={linkTitleInput}
                      onChange={(e) => setLinkTitleInput(e.target.value)}
                      placeholder="Label (e.g. Lesson Slides PDF)"
                    />
                    <input
                      className="input py-1.5 text-xs sm:col-span-2"
                      value={linkUrlInput}
                      onChange={(e) => setLinkUrlInput(e.target.value)}
                      placeholder="https://drive.google.com/file/d/..."
                    />
                    <button
                      type="button"
                      disabled={!linkUrlInput.trim()}
                      onClick={addDriveOrLinkAttachment}
                      className="btn py-1.5 px-3 text-xs justify-center"
                    >
                      <Plus size={14} /> Attach
                    </button>
                  </div>
                  {parsedLinkPreview?.isGoogleDrive && (
                    <div className="text-[11px] font-medium text-emerald-700">
                      Detected: <strong>{parsedLinkPreview.kindLabel}</strong> — in-portal preview &amp; direct download ready (ensure Drive sharing is set to &ldquo;Anyone with the link&rdquo;).
                    </div>
                  )}
                </div>

                {/* Added Attachments List */}
                {mAttachments.length > 0 && (
                  <div className="space-y-1.5">
                    {mAttachments.map((att) => {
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
                              setMAttachments((prev) => prev.filter((x) => x.id !== att.id))
                            }
                            className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                            title="Remove attachment"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-[#dce4df] bg-[#f8faf9] p-4 space-y-3">
                <div className="text-xs font-bold text-slate-900">
                  Target Audience (Who Can View This Module)
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { key: "all" as const, label: "All Staff & Teachers" },
                    { key: "selected" as const, label: "Selected Staff / Roles Only" },
                  ].map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setMTargetScope(opt.key)}
                      className={`rounded-xl border py-2 px-3 text-xs font-bold transition ${
                        mTargetScope === opt.key
                          ? "border-forest bg-mint-soft text-forest"
                          : "border-[#dce4df] bg-white text-slate-600"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {mTargetScope === "selected" && (
                  <div className="space-y-3 pt-1">
                    <div>
                      <div className="text-[11px] font-semibold text-slate-600 mb-1.5">
                        Target by Role (optional):
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {[
                          { value: "teacher", label: "Teacher" },
                          { value: "team_mentor", label: "Team Mentor" },
                          { value: "academic", label: "Academic" },
                          { value: "invigilator", label: "Invigilator" },
                          { value: "viva_desk", label: "Viva Desk" },
                          { value: "registration", label: "Counter Staff" },
                        ].map((r) => {
                          const active = mTargetRoles.includes(r.value);
                          return (
                            <button
                              key={r.value}
                              type="button"
                              onClick={() =>
                                setMTargetRoles((prev) =>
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
                    </div>

                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                        <span className="text-[11px] font-semibold text-slate-700">
                          Selected Teachers / Staff ({mTargetUserIds.length} selected)
                        </span>
                        <input
                          type="text"
                          value={staffSearch}
                          onChange={(e) => setStaffSearch(e.target.value)}
                          placeholder="Search name or role..."
                          className="rounded-full border border-[#d6e0da] bg-white px-3 py-1 text-[11px] outline-none w-44"
                        />
                      </div>
                      {mTargetUserIds.length > 0 && (
                        <p className="mb-1.5 text-[10px] font-medium text-emerald-700">
                          Restricted strictly to the {mTargetUserIds.length} selected user(s) below (role pills act only as a filter when specific users are checked).
                        </p>
                      )}
                      <div className="max-h-36 overflow-y-auto rounded-xl border border-[#dce4df] bg-white divide-y divide-[#eef2ef]">
                        {staffOptions
                          .filter((u) => {
                            if (
                              mTargetRoles.length > 0 &&
                              !mTargetRoles.includes(u.role) &&
                              !mTargetUserIds.includes(u.id)
                            ) {
                              return false;
                            }
                            const q = staffSearch.trim().toLowerCase();
                            if (!q) return true;
                            return (
                              u.full_name.toLowerCase().includes(q) ||
                              u.role.toLowerCase().includes(q)
                            );
                          })
                          .map((u) => {
                            const checked = mTargetUserIds.includes(u.id);
                            return (
                              <button
                                key={u.id}
                                type="button"
                                onClick={() =>
                                  setMTargetUserIds((prev) =>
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

              <label className="flex items-center gap-2.5 cursor-pointer text-xs font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={mPublished}
                  onChange={(e) => setMPublished(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 accent-forest"
                />
                Visible in Teachers Portal immediately
              </label>
            </div>

            <div className="flex shrink-0 justify-end gap-2.5 border-t border-slate-100 bg-[#f9fbfa] px-6 py-4">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setModalOpen(false)}
              >
                Cancel
              </button>
              <button type="submit" disabled={savingMod || uploadingFile} className="btn">
                {savingMod
                  ? "Saving..."
                  : editingMod
                  ? "Save Module"
                  : "Publish Module"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
