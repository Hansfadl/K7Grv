import React, { useState, useEffect, useMemo } from 'react';
import {
  MasterCaseGroup,
  GrievanceCase,
  InvestigationRecord,
  RootCauseAnalysis,
  ActionPlan,
  AuditLog,
  CaseRelationshipStatus,
} from '../types';
import { useAuth } from '../context/AuthContext';
import { useCases } from '../context/CaseContext';
import {
  getCaseInvestigations,
  getCaseRootCauses,
  getCaseActionPlans,
  getGroupingAuditLogs,
} from '../services/db';
import {
  X,
  Layers,
  ShieldCheck,
  AlertTriangle,
  Unlink,
  Eye,
  Calendar,
  MapPin,
  FileText,
  Search,
  CheckSquare,
  History,
  GitFork,
  Shield,
  User,
  Edit3,
  CheckCircle2,
  Trash2,
  Info,
  Clock,
} from 'lucide-react';

interface MasterCaseDetailModalProps {
  group: MasterCaseGroup | null;
  isOpen: boolean;
  onClose: () => void;
  onAddMoreReports?: (group: MasterCaseGroup) => void;
}

export function getRelationshipBadgeClasses(status?: CaseRelationshipStatus): string {
  switch (status) {
    case 'Recurring Case':
      return 'bg-rose-100 text-rose-800 border-rose-200';
    case 'Similar Case':
      return 'bg-indigo-100 text-indigo-800 border-indigo-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

export const MasterCaseDetailModal: React.FC<MasterCaseDetailModalProps> = ({
  group,
  isOpen,
  onClose,
  onAddMoreReports,
}) => {
  const {
    cases,
    openCaseDetail,
    handleUnlinkCase,
    handleUpdateMasterCase,
    handleDissolveMasterCase,
  } = useCases();
  const { confidentialMode, isPic } = useAuth();

  const [activeTab, setActiveTab] = useState<'reports' | 'investigations' | 'capa' | 'audit'>('reports');
  const [isLoadingDetails, setIsLoadingDetails] = useState(false);

  const [investigationsByCase, setInvestigationsByCase] = useState<Record<string, InvestigationRecord[]>>({});
  const [rcasByCase, setRcasByCase] = useState<Record<string, RootCauseAnalysis[]>>({});
  const [capasByCase, setCapasByCase] = useState<Record<string, ActionPlan[]>>({});
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  // Unlink dialog state
  const [caseToUnlink, setCaseToUnlink] = useState<GrievanceCase | null>(null);
  const [unlinkReason, setUnlinkReason] = useState('Not directly related after HR review');
  const [isUnlinking, setIsUnlinking] = useState(false);

  // Edit Master Case dialog state
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editStatus, setEditStatus] = useState<CaseRelationshipStatus>('Similar Case');
  const [editNotes, setEditNotes] = useState('');
  const [editReason, setEditReason] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Dissolve confirmation state
  const [showDissolveConfirm, setShowDissolveConfirm] = useState(false);
  const [dissolveReason, setDissolveReason] = useState('');
  const [isDissolving, setIsDissolving] = useState(false);

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const linkedCases = useMemo(() => {
    if (!group) return [];
    return cases
      .filter((c) => group.linkedCaseIds.includes(c.id))
      .sort((a, b) => (b.dateReceived || '').localeCompare(a.dateReceived || ''));
  }, [group, cases]);

  const dateRangeLabel = useMemo(() => {
    const dates = linkedCases.map((c) => c.dateReceived).filter(Boolean).sort();
    if (dates.length === 0) return '-';
    if (dates.length === 1) return dates[0];
    return `${dates[0]} to ${dates[dates.length - 1]}`;
  }, [linkedCases]);

  const uniqueLocations = useMemo(() => {
    return Array.from(new Set(linkedCases.map((c) => (c.location || '').trim()).filter(Boolean)));
  }, [linkedCases]);

  const uniqueCategories = useMemo(() => {
    return Array.from(new Set(linkedCases.map((c) => c.complaintCategory).filter(Boolean)));
  }, [linkedCases]);

  const allInvestigations = useMemo(() => {
    const rows: { ticketId: string; caseObj: GrievanceCase; record: InvestigationRecord }[] = [];
    linkedCases.forEach((c) => {
      (investigationsByCase[c.id] || []).forEach((rec) => {
        rows.push({ ticketId: c.ticketId, caseObj: c, record: rec });
      });
    });
    return rows.sort((a, b) =>
      (b.record.investigationDate || b.record.createdAt || '').localeCompare(
        a.record.investigationDate || a.record.createdAt || ''
      )
    );
  }, [linkedCases, investigationsByCase]);

  const allRcas = useMemo(() => {
    const rows: { ticketId: string; caseObj: GrievanceCase; record: RootCauseAnalysis }[] = [];
    linkedCases.forEach((c) => {
      (rcasByCase[c.id] || []).forEach((rec) => {
        rows.push({ ticketId: c.ticketId, caseObj: c, record: rec });
      });
    });
    return rows;
  }, [linkedCases, rcasByCase]);

  const allCapas = useMemo(() => {
    const rows: { ticketId: string; caseObj: GrievanceCase; plan: ActionPlan }[] = [];
    linkedCases.forEach((c) => {
      (capasByCase[c.id] || []).forEach((plan) => {
        rows.push({ ticketId: c.ticketId, caseObj: c, plan });
      });
    });
    return rows.sort((a, b) => (a.plan.targetDate || '9999').localeCompare(b.plan.targetDate || '9999'));
  }, [linkedCases, capasByCase]);

  const groupAuditLogs = useMemo(() => {
    if (!group) return [];
    const ticketSet = new Set(group.linkedTicketIds);
    return auditLogs.filter(
      (l) =>
        l.caseId === group.id ||
        l.ticketId === group.masterCaseId ||
        (l.details && l.details.includes(group.masterCaseId)) ||
        (l.ticketId && ticketSet.has(l.ticketId))
    );
  }, [group, auditLogs]);

  const loadConsolidatedData = async () => {
    if (!group) return;
    setIsLoadingDetails(true);
    try {
      const invMap: Record<string, InvestigationRecord[]> = {};
      const rcaMap: Record<string, RootCauseAnalysis[]> = {};
      const capaMap: Record<string, ActionPlan[]> = {};

      await Promise.all(
        linkedCases.map(async (c) => {
          const [invs, rcas, plans] = await Promise.all([
            getCaseInvestigations(c.id),
            getCaseRootCauses(c.id),
            getCaseActionPlans(c.id),
          ]);
          invMap[c.id] = invs;
          rcaMap[c.id] = rcas;
          capaMap[c.id] = plans;
        })
      );

      setInvestigationsByCase(invMap);
      setRcasByCase(rcaMap);
      setCapasByCase(capaMap);

      const logs = await getGroupingAuditLogs();
      setAuditLogs(logs);
    } finally {
      setIsLoadingDetails(false);
    }
  };

  useEffect(() => {
    if (isOpen && group) {
      setFeedback(null);
      setIsEditing(false);
      setShowDissolveConfirm(false);
      setCaseToUnlink(null);
      setEditTitle(group.title);
      setEditStatus(group.relationshipStatus);
      setEditNotes(group.hrNotes || '');
      setEditReason('');
      loadConsolidatedData();
    }
  }, [isOpen, group?.id, group?.linkedCaseIds.length]);

  if (!isOpen || !group) return null;

  const confirmUnlink = async () => {
    if (!caseToUnlink) return;
    setIsUnlinking(true);
    setFeedback(null);
    try {
      await handleUnlinkCase(group, caseToUnlink, unlinkReason.trim() || 'Unlinked by HR');
      setFeedback({
        type: 'success',
        message: `Ticket ${caseToUnlink.ticketId} was unlinked from ${group.masterCaseId}. The original grievance record is preserved as a Single Case.`,
      });
      setCaseToUnlink(null);
      setUnlinkReason('Not directly related after HR review');
      const logs = await getGroupingAuditLogs();
      setAuditLogs(logs);
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message || 'Failed to unlink ticket.' });
    } finally {
      setIsUnlinking(false);
    }
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTitle.trim()) return;
    setIsSavingEdit(true);
    setFeedback(null);
    try {
      await handleUpdateMasterCase(
        group,
        {
          title: editTitle.trim(),
          relationshipStatus: editStatus,
          hrNotes: editNotes.trim(),
        },
        editReason.trim() || undefined
      );
      setIsEditing(false);
      setEditReason('');
      setFeedback({ type: 'success', message: `Master Case ${group.masterCaseId} updated and logged in audit trail.` });
      const logs = await getGroupingAuditLogs();
      setAuditLogs(logs);
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message || 'Failed to update Master Case.' });
    } finally {
      setIsSavingEdit(false);
    }
  };

  const confirmDissolve = async () => {
    if (!dissolveReason.trim()) return;
    setIsDissolving(true);
    try {
      await handleDissolveMasterCase(group, dissolveReason.trim());
      setShowDissolveConfirm(false);
      onClose();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message || 'Failed to dissolve Master Case.' });
    } finally {
      setIsDissolving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white rounded-2xl w-full max-w-6xl max-h-[92vh] shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="bg-slate-900 text-white px-5 py-4 flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold px-2.5 py-0.5 rounded bg-blue-600 text-white">
                <Layers className="w-3.5 h-3.5" />
                {group.masterCaseId}
              </span>
              <span
                className={`px-2 py-0.5 rounded text-[11px] font-bold border ${getRelationshipBadgeClasses(
                  group.relationshipStatus
                )}`}
              >
                {group.relationshipStatus}
              </span>
              <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-500/20 text-emerald-200 border border-emerald-400/30 inline-flex items-center gap-1">
                <ShieldCheck className="w-3 h-3" />
                {group.approvalStatus}
              </span>
              {group.isDissolved && (
                <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-rose-500/20 text-rose-200 border border-rose-400/30">
                  Dissolved (Historical Record)
                </span>
              )}
            </div>
            <h3 className="text-lg font-bold text-white leading-snug">{group.title}</h3>
            <p className="text-[11px] text-slate-300 mt-1">
              Verified by <strong>{group.verifiedBy}</strong> ({group.verifiedByRole}) on {group.verifiedAt}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!isPic && !group.isDissolved && (
              <>
                {onAddMoreReports && (
                  <button
                    type="button"
                    onClick={() => onAddMoreReports(group)}
                    className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    Add Tickets
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsEditing((prev) => !prev)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-semibold transition border border-slate-700"
                  title="Edit Master Case metadata & relationship status"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Edit</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Summary Metrics Strip */}
        <div className="bg-slate-50 border-b border-slate-200 px-5 py-3 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs shrink-0">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
              Linked Reports
            </span>
            <span className="text-base font-extrabold text-slate-900">
              {linkedCases.length} <span className="text-xs font-semibold text-slate-500">tickets</span>
            </span>
          </div>
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
              Reporting Period
            </span>
            <span className="font-semibold text-slate-800 inline-flex items-center gap-1 mt-0.5">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              {dateRangeLabel}
            </span>
          </div>
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
              Locations
            </span>
            <span className="font-semibold text-slate-800 truncate block mt-0.5" title={uniqueLocations.join(', ')}>
              {uniqueLocations.length > 0 ? uniqueLocations.join(', ') : 'Unspecified'}
            </span>
          </div>
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
              Findings / CAPA
            </span>
            <span className="font-semibold text-slate-800 block mt-0.5">
              {allInvestigations.length} Findings &bull; {allCapas.length} Actions
            </span>
          </div>
        </div>

        {/* Governance Notice */}
        <div className="px-5 py-2.5 bg-amber-50 border-b border-amber-200 text-xs text-amber-900 flex items-start gap-2 shrink-0">
          <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <span>
            <strong>Independent Root Cause Governance:</strong> Grouping links related complaints for consolidated HR
            monitoring only. Each original Ticket ID, complaint description, investigation record, and 6M Root Cause
            Analysis remains independent and is never merged or assumed to share the same root cause.
          </span>
        </div>

        {/* Edit Panel */}
        {isEditing && !group.isDissolved && (
          <form onSubmit={saveEdit} className="px-5 py-3 bg-blue-50/70 border-b border-blue-200 space-y-3 shrink-0">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="md:col-span-2">
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Master Case Title *</label>
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  required
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Relationship Status *</label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as CaseRelationshipStatus)}
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="Single Case">Single Case</option>
                  <option value="Similar Case">Similar Case</option>
                  <option value="Recurring Case">Recurring Case</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">HR Verification Notes</label>
                <input
                  type="text"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Context for why these reports are linked..."
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Reason for Change (Audit Log)</label>
                <input
                  type="text"
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  placeholder="e.g., Reclassified after follow-up review"
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-200/60 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSavingEdit}
                className="px-3.5 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50"
              >
                {isSavingEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        )}

        {/* Feedback Banner */}
        {feedback && (
          <div
            className={`mx-5 mt-3 p-2.5 rounded-lg text-xs flex items-center justify-between gap-2 border shrink-0 ${
              feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            <div className="flex items-center gap-2">
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span>{feedback.message}</span>
            </div>
            <button onClick={() => setFeedback(null)} className="text-current opacity-70 hover:opacity-100">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="px-5 pt-3 border-b border-slate-200 flex items-center justify-between gap-2 overflow-x-auto shrink-0">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('reports')}
              className={`px-3 py-2 text-xs font-bold border-b-2 transition inline-flex items-center gap-1.5 whitespace-nowrap ${
                activeTab === 'reports'
                  ? 'border-blue-600 text-blue-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              Linked Reports ({linkedCases.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('investigations')}
              className={`px-3 py-2 text-xs font-bold border-b-2 transition inline-flex items-center gap-1.5 whitespace-nowrap ${
                activeTab === 'investigations'
                  ? 'border-blue-600 text-blue-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Search className="w-3.5 h-3.5" />
              Investigation Findings ({allInvestigations.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('capa')}
              className={`px-3 py-2 text-xs font-bold border-b-2 transition inline-flex items-center gap-1.5 whitespace-nowrap ${
                activeTab === 'capa'
                  ? 'border-blue-600 text-blue-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <CheckSquare className="w-3.5 h-3.5" />
              Corrective Actions ({allCapas.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('audit')}
              className={`px-3 py-2 text-xs font-bold border-b-2 transition inline-flex items-center gap-1.5 whitespace-nowrap ${
                activeTab === 'audit'
                  ? 'border-blue-600 text-blue-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              Audit Trail ({groupAuditLogs.length})
            </button>
          </div>

          {!isPic && !group.isDissolved && (
            <button
              type="button"
              onClick={() => setShowDissolveConfirm(true)}
              className="mb-1.5 text-[11px] font-semibold text-rose-600 hover:text-rose-700 hover:bg-rose-50 px-2.5 py-1 rounded-lg transition inline-flex items-center gap-1 whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Dissolve Group
            </button>
          )}
        </div>

        {/* Body Content */}
        <div className="flex-1 overflow-y-auto p-5 bg-slate-50/50 space-y-4">
          {group.hrNotes && activeTab === 'reports' && (
            <div className="p-3 bg-white border border-slate-200 rounded-xl text-xs">
              <span className="font-bold text-slate-700 block mb-0.5">HR Grouping Rationale &amp; Notes:</span>
              <p className="text-slate-600">{group.hrNotes}</p>
              {uniqueCategories.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {uniqueCategories.map((cat) => (
                    <span
                      key={cat}
                      className="px-2 py-0.5 text-[10px] font-semibold rounded bg-slate-100 text-slate-700 border border-slate-200"
                    >
                      {cat}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {isLoadingDetails && activeTab !== 'reports' ? (
            <div className="py-12 text-center text-xs text-slate-500">
              Loading consolidated records across linked tickets...
            </div>
          ) : null}

          {/* TAB 1: LINKED REPORTS & DESCRIPTIONS */}
          {activeTab === 'reports' && (
            <>
              {linkedCases.length === 0 ? (
                <div className="p-10 text-center bg-white border border-dashed border-slate-300 rounded-xl text-xs text-slate-500">
                  No tickets are currently linked to this Master Case. All original records remain preserved in the Case Directory.
                </div>
              ) : (
                <div className="space-y-3">
                  {linkedCases.map((c) => (
                    <div
                      key={c.id}
                      className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs space-y-2.5"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-100">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-xs text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                            {c.ticketId}
                          </span>
                          <span className="text-xs font-semibold text-slate-800">{c.complaintCategory}</span>
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                            {c.department}
                          </span>
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                            {c.status}
                          </span>
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-50 text-slate-600 border border-slate-200">
                            {c.priority}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openCaseDetail(c, 'overview')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Inspect Ticket
                          </button>
                          {!isPic && !group.isDissolved && (
                            <button
                              type="button"
                              onClick={() => {
                                setCaseToUnlink(c);
                                setUnlinkReason('Not directly related after HR review');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 transition"
                              title="Unlink from Master Case without deleting original record"
                            >
                              <Unlink className="w-3.5 h-3.5" />
                              Unlink
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] text-slate-600">
                        <div className="flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          <span>Reported: <strong className="text-slate-800">{c.dateReceived}</strong></span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-slate-400" />
                          <span className="truncate">
                            Location: <strong className="text-slate-800">{c.location || 'Not specified'}</strong>
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {c.isAnonymous ? (
                            <Shield className="w-3.5 h-3.5 text-slate-400" />
                          ) : (
                            <User className="w-3.5 h-3.5 text-slate-400" />
                          )}
                          <span className="truncate">
                            Reporter:{' '}
                            <strong className="text-slate-800">
                              {c.isAnonymous
                                ? confidentialMode
                                  ? c.anonymousAlias || 'Protected Whistleblower'
                                  : `${c.anonymousAlias || 'Anonymous'} [UNMASKED]`
                                : c.employeeName}
                            </strong>
                          </span>
                        </div>
                      </div>

                      <div className="p-3 bg-slate-50 rounded-lg border border-slate-100 text-xs text-slate-800 leading-relaxed whitespace-pre-line">
                        {c.description}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500 pt-1">
                        <span>Channel: {c.channelReceived || 'Online'} &bull; PIC: {c.assignedPic || 'Unassigned'}</span>
                        <span>
                          Independent Findings: <strong>{(investigationsByCase[c.id] || []).length}</strong> &bull; 6M RCA Entries:{' '}
                          <strong>{(rcasByCase[c.id] || []).length}</strong> &bull; CAPA:{' '}
                          <strong>{(capasByCase[c.id] || []).length}</strong>
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {/* TAB 2: CONSOLIDATED INVESTIGATION FINDINGS & 6M RCA */}
          {activeTab === 'investigations' && !isLoadingDetails && (
            <div className="space-y-4">
              <div className="space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Investigation Findings Across Linked Tickets
                </h4>
                {allInvestigations.length === 0 ? (
                  <div className="p-8 bg-white border border-dashed border-slate-300 rounded-xl text-center text-xs text-slate-500">
                    No investigation findings have been logged yet for the tickets in this Master Case.
                  </div>
                ) : (
                  allInvestigations.map(({ ticketId, caseObj, record }) => (
                    <div key={record.id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                            {ticketId}
                          </span>
                          <span className="font-semibold text-slate-800">
                            {record.investigationDetails || 'Investigation Record'}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-[11px] text-slate-500">
                          <Clock className="w-3.5 h-3.5" />
                          <span>{record.investigationDate}</span>
                          <button
                            type="button"
                            onClick={() => openCaseDetail(caseObj, 'investigation')}
                            className="text-blue-600 hover:text-blue-800 font-semibold ml-1"
                          >
                            Open
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
                        <div>
                          <span className="font-bold text-slate-600 block">Findings:</span>
                          <p className="text-slate-800 whitespace-pre-line mt-0.5">{record.findings || '-'}</p>
                        </div>
                        <div>
                          <span className="font-bold text-slate-600 block">Conclusion:</span>
                          <p className="text-slate-800 whitespace-pre-line mt-0.5">{record.conclusion || '-'}</p>
                        </div>
                      </div>
                      {record.recommendedActions && (
                        <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-100 text-[11px]">
                          <span className="font-bold text-slate-600">Recommended Actions: </span>
                          <span className="text-slate-800">{record.recommendedActions}</span>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              <div className="space-y-3 pt-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                    <GitFork className="w-3.5 h-3.5" />
                    Per-Ticket 6M Root Cause Analysis (Independent — Never Auto-Merged)
                  </h4>
                </div>
                {allRcas.length === 0 ? (
                  <div className="p-6 bg-white border border-dashed border-slate-300 rounded-xl text-center text-xs text-slate-500">
                    No 6M Root Cause Analysis entries recorded yet for linked tickets.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {allRcas.map(({ ticketId, record }) => (
                      <div key={record.id} className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-1.5 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-bold text-blue-700">{ticketId}</span>
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-50 text-indigo-800 border border-indigo-200">
                            6M: {record.category}
                          </span>
                        </div>
                        <p className="text-slate-800 font-medium">{record.rootCause}</p>
                        {record.contributingFactors && (
                          <p className="text-[11px] text-slate-600">
                            <strong>Factors:</strong> {record.contributingFactors}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: CONSOLIDATED CORRECTIVE ACTIONS (CAPA) */}
          {activeTab === 'capa' && !isLoadingDetails && (
            <div className="space-y-3">
              {allCapas.length === 0 ? (
                <div className="p-10 bg-white border border-dashed border-slate-300 rounded-xl text-center text-xs text-slate-500">
                  No corrective or preventive actions (CAPA) recorded yet across linked tickets.
                </div>
              ) : (
                <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-100 text-slate-600 uppercase tracking-wider text-[10px] font-bold border-b border-slate-200">
                        <th className="py-2.5 px-3">Ticket ID</th>
                        <th className="py-2.5 px-3">Action Plan Description</th>
                        <th className="py-2.5 px-3">Action Taken</th>
                        <th className="py-2.5 px-3">PIC</th>
                        <th className="py-2.5 px-3">Target Date</th>
                        <th className="py-2.5 px-3">Status</th>
                        <th className="py-2.5 px-3 text-right">Open</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {allCapas.map(({ ticketId, caseObj, plan }) => {
                        const completed = plan.progressStatus === 'Completed' || plan.status === 'Completed';
                        return (
                          <tr key={plan.id} className="hover:bg-slate-50">
                            <td className="py-2.5 px-3 font-mono font-bold text-blue-700 whitespace-nowrap">
                              {ticketId}
                            </td>
                            <td className="py-2.5 px-3 font-medium text-slate-800 max-w-xs">
                              {plan.description || plan.title}
                            </td>
                            <td className="py-2.5 px-3 text-slate-600 max-w-xs">
                              {plan.actionTaken || '-'}
                            </td>
                            <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                              {plan.responsiblePic || plan.assignedTo || '-'}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-slate-600 whitespace-nowrap">
                              {plan.targetDate || '-'}
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                                  completed
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : 'bg-amber-50 text-amber-800 border-amber-200'
                                }`}
                              >
                                {completed ? 'Completed' : 'Progress'}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => openCaseDetail(caseObj, 'action_plan')}
                                className="text-blue-600 hover:text-blue-800 font-semibold text-[11px]"
                              >
                                View
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: GROUPING AUDIT TRAIL */}
          {activeTab === 'audit' && !isLoadingDetails && (
            <div className="space-y-2.5">
              {groupAuditLogs.length === 0 ? (
                <div className="p-8 bg-white border border-dashed border-slate-300 rounded-xl text-center text-xs text-slate-500">
                  No grouping audit entries found for this Master Case yet.
                </div>
              ) : (
                groupAuditLogs.map((log) => (
                  <div key={log.id} className="bg-white border border-slate-200 rounded-xl p-3.5 text-xs space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-200">
                        {log.action}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500">{log.timestamp}</span>
                    </div>
                    <p className="text-slate-800 leading-relaxed">{log.details}</p>
                    <p className="text-[10px] text-slate-500">
                      Actor: <strong>{log.userName}</strong> ({log.userRole})
                      {log.device ? ` • ${log.device}` : ''}
                    </p>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>

      {/* Unlink Ticket Confirmation Modal */}
      {caseToUnlink && (
        <div className="fixed inset-0 z-[60] bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="bg-slate-900 text-white px-4 py-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Unlink className="w-4 h-4 text-rose-400" />
                <h4 className="text-sm font-bold">Unlink Ticket from Master Case</h4>
              </div>
              <button onClick={() => setCaseToUnlink(null)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <p className="text-slate-700 leading-relaxed">
                You are unlinking <strong className="font-mono text-blue-700">{caseToUnlink.ticketId}</strong> from{' '}
                <strong className="font-mono">{group.masterCaseId}</strong>. The original grievance record, findings,
                and corrective actions will <strong>NOT be deleted</strong> and will revert to{' '}
                <strong>Single Case</strong>.
              </p>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Reason for Unlinking *</label>
                <textarea
                  rows={2}
                  value={unlinkReason}
                  onChange={(e) => setUnlinkReason(e.target.value)}
                  className="w-full p-2.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder="Provide reason for the audit log..."
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setCaseToUnlink(null)}
                  className="px-3 py-1.5 rounded-lg text-slate-600 hover:bg-slate-100 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isUnlinking || !unlinkReason.trim()}
                  onClick={confirmUnlink}
                  className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold disabled:opacity-50 inline-flex items-center gap-1.5"
                >
                  <Unlink className="w-3.5 h-3.5" />
                  {isUnlinking ? 'Unlinking...' : 'Confirm Unlink'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Dissolve Master Case Confirmation Modal */}
      {showDissolveConfirm && (
        <div className="fixed inset-0 z-[60] bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="bg-rose-600 text-white px-4 py-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4" />
                <h4 className="text-sm font-bold">Dissolve Master Case Group</h4>
              </div>
              <button onClick={() => setShowDissolveConfirm(false)} className="text-rose-100 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <p className="text-slate-700 leading-relaxed">
                This will unlink all <strong>{linkedCases.length}</strong> ticket(s) from{' '}
                <strong className="font-mono">{group.masterCaseId}</strong> and mark the Master Case as dissolved for
                audit history. <strong>No original grievance records will be deleted.</strong>
              </p>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Reason for Dissolution *</label>
                <textarea
                  rows={2}
                  value={dissolveReason}
                  onChange={(e) => setDissolveReason(e.target.value)}
                  className="w-full p-2.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500"
                  placeholder="e.g., Investigations confirmed complaints are unrelated"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowDissolveConfirm(false)}
                  className="px-3 py-1.5 rounded-lg text-slate-600 hover:bg-slate-100 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isDissolving || !dissolveReason.trim()}
                  onClick={confirmDissolve}
                  className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold disabled:opacity-50"
                >
                  {isDissolving ? 'Dissolving...' : 'Dissolve Group'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
