import React, { useState, useMemo, useEffect } from 'react';
import {
  GrievanceCase,
  MasterCaseGroup,
  CaseRelationshipStatus,
  MasterCategory,
  MasterDepartment,
  AuditLog,
} from '../types';
import { useCases } from '../context/CaseContext';
import { useAuth } from '../context/AuthContext';
import { getCategories, getDepartments, getGroupingAuditLogs } from '../services/db';
import { INITIAL_CATEGORIES, INITIAL_DEPARTMENTS } from '../services/mockData';
import {
  findPotentialSimilarClusters,
  generateMasterCaseCode,
  getUniqueLocations,
  extractKeywords,
} from '../services/caseGrouping';
import { MasterCaseDetailModal, getRelationshipBadgeClasses } from './MasterCaseDetailModal';
import {
  Layers,
  Search,
  RotateCcw,
  ShieldCheck,
  AlertTriangle,
  CheckSquare,
  Square,
  Link2,
  Eye,
  MapPin,
  Calendar,
  History,
  Info,
  X,
  Plus,
  CheckCircle2,
  Filter,
  ChevronDown,
  ChevronUp,
  FolderOpen,
} from 'lucide-react';

interface CaseGroupingViewProps {
  onOpenCase: (c: GrievanceCase) => void;
}

export const CaseGroupingView: React.FC<CaseGroupingViewProps> = ({ onOpenCase }) => {
  const {
    cases,
    masterCases,
    activeMasterCases,
    handleCreateMasterCase,
    handleLinkCasesToMasterCase,
  } = useCases();
  const { currentUser, isPic } = useAuth();

  const [activeTab, setActiveTab] = useState<'identify' | 'master_cases' | 'audit'>('identify');
  const [categories, setCategories] = useState<MasterCategory[]>(INITIAL_CATEGORIES);
  const [departments, setDepartments] = useState<MasterDepartment[]>(INITIAL_DEPARTMENTS);

  // Filters for Identify & Group tab
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [locationFilter, setLocationFilter] = useState('all');
  const [relationshipFilter, setRelationshipFilter] = useState('all');
  const [groupScopeFilter, setGroupScopeFilter] = useState<'all' | 'ungrouped' | 'grouped'>('all');

  // Master Cases tab filters
  const [masterSearch, setMasterSearch] = useState('');
  const [masterStatusFilter, setMasterStatusFilter] = useState('all');
  const [showDissolved, setShowDissolved] = useState(false);

  // Advisory Screening Panel
  const [showCandidatesPanel, setShowCandidatesPanel] = useState(true);

  // Manual Multi-selection
  const [selectedCaseIds, setSelectedCaseIds] = useState<string[]>([]);

  // Create Master Case Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newMasterCode, setNewMasterCode] = useState('');
  const [newMasterTitle, setNewMasterTitle] = useState('');
  const [newRelStatus, setNewRelStatus] = useState<CaseRelationshipStatus>('Similar Case');
  const [newHrNotes, setNewHrNotes] = useState('');
  const [newVerifiedChecked, setNewVerifiedChecked] = useState(false);
  const [isSubmittingCreate, setIsSubmittingCreate] = useState(false);

  // Link to Existing Master Case Modal
  const [showLinkModal, setShowLinkModal] = useState(false);
  const [targetMasterId, setTargetMasterId] = useState('');
  const [linkRelStatus, setLinkRelStatus] = useState<CaseRelationshipStatus>('Similar Case');
  const [linkHrNotes, setLinkHrNotes] = useState('');
  const [linkVerifiedChecked, setLinkVerifiedChecked] = useState(false);
  const [isSubmittingLink, setIsSubmittingLink] = useState(false);

  // Consolidated Master Case Detail Modal
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);
  const activeGroup = useMemo(
    () => masterCases.find((g) => g.id === activeGroupId) || null,
    [masterCases, activeGroupId]
  );

  // Grouping Audit Log Tab
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [auditSearch, setAuditSearch] = useState('');
  const [isLoadingAudit, setIsLoadingAudit] = useState(false);

  // Feedback Banner
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    getCategories().then((c) => c && c.length > 0 && setCategories(c));
    getDepartments().then((d) => d && d.length > 0 && setDepartments(d));
  }, []);

  const refreshAuditLogs = async () => {
    setIsLoadingAudit(true);
    try {
      const logs = await getGroupingAuditLogs();
      setAuditLogs(logs);
    } finally {
      setIsLoadingAudit(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'audit') {
      refreshAuditLogs();
    }
  }, [activeTab]);

  const uniqueLocations = useMemo(() => getUniqueLocations(cases), [cases]);

  const potentialClusters = useMemo(() => findPotentialSimilarClusters(cases), [cases]);

  const filteredCases = useMemo(() => {
    return cases.filter((c) => {
      if (groupScopeFilter === 'ungrouped' && c.masterCaseId) return false;
      if (groupScopeFilter === 'grouped' && !c.masterCaseId) return false;

      const relStatus: CaseRelationshipStatus = c.relationshipStatus || (c.masterCaseId ? 'Similar Case' : 'Single Case');
      if (relationshipFilter !== 'all' && relStatus !== relationshipFilter) return false;

      if (categoryFilter !== 'all' && c.complaintCategory !== categoryFilter) return false;
      if (departmentFilter !== 'all' && c.department !== departmentFilter) return false;

      if (locationFilter !== 'all') {
        const cLoc = (c.location || '').trim().toLowerCase();
        if (locationFilter === '__unspecified__') {
          if (cLoc) return false;
        } else if (cLoc !== locationFilter.toLowerCase()) {
          return false;
        }
      }

      if (searchQuery.trim()) {
        const terms = searchQuery
          .toLowerCase()
          .split(/[\s,]+/)
          .filter(Boolean);
        const haystack = [
          c.ticketId,
          c.description,
          c.complaintCategory,
          c.department,
          c.location || '',
          c.involvedParties || '',
          c.channelReceived || '',
          c.masterCaseCode || '',
          relStatus,
        ]
          .join(' ')
          .toLowerCase();

        if (!terms.every((t) => haystack.includes(t))) return false;
      }

      return true;
    });
  }, [cases, groupScopeFilter, relationshipFilter, categoryFilter, departmentFilter, locationFilter, searchQuery]);

  const filteredMasterCases = useMemo(() => {
    return masterCases.filter((g) => {
      if (!showDissolved && g.isDissolved) return false;
      if (masterStatusFilter !== 'all' && g.relationshipStatus !== masterStatusFilter) return false;
      if (masterSearch.trim()) {
        const q = masterSearch.toLowerCase();
        const hit =
          g.masterCaseId.toLowerCase().includes(q) ||
          g.title.toLowerCase().includes(q) ||
          g.linkedTicketIds.some((tid) => tid.toLowerCase().includes(q)) ||
          g.categories.some((cat) => cat.toLowerCase().includes(q)) ||
          g.locations.some((loc) => loc.toLowerCase().includes(q)) ||
          (g.hrNotes && g.hrNotes.toLowerCase().includes(q));
        if (!hit) return false;
      }
      return true;
    });
  }, [masterCases, showDissolved, masterStatusFilter, masterSearch]);

  const filteredAuditLogs = useMemo(() => {
    if (!auditSearch.trim()) return auditLogs;
    const q = auditSearch.toLowerCase();
    return auditLogs.filter(
      (l) =>
        (l.action || '').toLowerCase().includes(q) ||
        (l.ticketId || '').toLowerCase().includes(q) ||
        (l.userName || '').toLowerCase().includes(q) ||
        (l.details || '').toLowerCase().includes(q)
    );
  }, [auditLogs, auditSearch]);

  const selectedCases = useMemo(
    () => cases.filter((c) => selectedCaseIds.includes(c.id)),
    [cases, selectedCaseIds]
  );
  const selectedUngroupedCases = useMemo(
    () => selectedCases.filter((c) => !c.masterCaseId),
    [selectedCases]
  );
  const totalLinkedReports = useMemo(
    () => cases.filter((c) => Boolean(c.masterCaseId)).length,
    [cases]
  );
  const singleCaseCount = useMemo(
    () => cases.filter((c) => !c.masterCaseId).length,
    [cases]
  );

  const resetFilters = () => {
    setSearchQuery('');
    setCategoryFilter('all');
    setDepartmentFilter('all');
    setLocationFilter('all');
    setRelationshipFilter('all');
    setGroupScopeFilter('all');
  };

  const toggleSelectCase = (caseObj: GrievanceCase) => {
    setSelectedCaseIds((prev) =>
      prev.includes(caseObj.id) ? prev.filter((id) => id !== caseObj.id) : [...prev, caseObj.id]
    );
  };

  const handleSelectCandidateCluster = (clusterCases: GrievanceCase[]) => {
    const ids = clusterCases.map((c) => c.id);
    setSelectedCaseIds(ids);
    setActiveTab('identify');
    setFeedback({
      type: 'success',
      message: `Selected ${ids.length} candidate ticket(s) for HR review. No grouping or root cause classification has been applied yet.`,
    });
  };

  const openCreateMasterModal = () => {
    const toGroup = selectedUngroupedCases;
    if (toGroup.length < 2) {
      setFeedback({
        type: 'error',
        message: 'Select at least 2 ungrouped grievance tickets to create a new Master Case.',
      });
      return;
    }
    const code = generateMasterCaseCode(masterCases);
    const topCategory = toGroup[0].complaintCategory;
    const topDept = toGroup[0].department;
    setNewMasterCode(code);
    setNewMasterTitle(`${topCategory} — ${topDept} (${toGroup.length} Related Reports)`);
    setNewRelStatus('Similar Case');
    setNewHrNotes('');
    setNewVerifiedChecked(false);
    setShowCreateModal(true);
  };

  const openLinkExistingModal = (preselectedGroup?: MasterCaseGroup) => {
    if (activeMasterCases.length === 0) return;
    const chosen = preselectedGroup || activeMasterCases[0];
    setTargetMasterId(chosen.id);
    setLinkRelStatus(chosen.relationshipStatus);
    setLinkHrNotes('');
    setLinkVerifiedChecked(false);
    setShowLinkModal(true);
  };

  const submitCreateMasterCase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newVerifiedChecked || selectedUngroupedCases.length < 2) return;
    setIsSubmittingCreate(true);
    setFeedback(null);
    try {
      const combinedText = selectedUngroupedCases
        .map((c) => `${c.complaintCategory} ${c.location || ''} ${c.description}`)
        .join(' ');
      const created = await handleCreateMasterCase(
        {
          masterCaseId: newMasterCode.trim().toUpperCase(),
          title: newMasterTitle.trim(),
          relationshipStatus: newRelStatus,
          hrNotes: newHrNotes.trim(),
          sharedKeywords: extractKeywords(combinedText).slice(0, 10),
        },
        selectedUngroupedCases
      );
      setShowCreateModal(false);
      setSelectedCaseIds([]);
      setFeedback({
        type: 'success',
        message: `Master Case ${created.masterCaseId} created with ${created.linkedTicketIds.length} linked reports and recorded in the audit log.`,
      });
      setActiveGroupId(created.id);
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message || 'Failed to create Master Case.' });
    } finally {
      setIsSubmittingCreate(false);
    }
  };

  const submitLinkExisting = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetGroup = activeMasterCases.find((g) => g.id === targetMasterId);
    if (!targetGroup || !linkVerifiedChecked || selectedUngroupedCases.length === 0) return;
    setIsSubmittingLink(true);
    setFeedback(null);
    try {
      const updated = await handleLinkCasesToMasterCase(
        targetGroup,
        selectedUngroupedCases,
        linkRelStatus,
        linkHrNotes.trim()
      );
      setShowLinkModal(false);
      setSelectedCaseIds([]);
      setFeedback({
        type: 'success',
        message: `Linked ${selectedUngroupedCases.length} ticket(s) to Master Case ${updated.masterCaseId}. Total linked reports: ${updated.linkedTicketIds.length}.`,
      });
      setActiveGroupId(updated.id);
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message || 'Failed to link tickets to Master Case.' });
    } finally {
      setIsSubmittingLink(false);
    }
  };

  if (isPic) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center max-w-xl mx-auto mt-8 shadow-xs">
        <AlertTriangle className="w-10 h-10 text-amber-500 mx-auto mb-3" />
        <h2 className="text-base font-bold text-slate-900">Restricted HR Module</h2>
        <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
          Multiple Case Identification &amp; Grouping is restricted to authorized HR personnel ({currentUser?.role}) to
          preserve confidentiality across departments and ensure HR verification before grouping reports.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header & KPI Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Layers className="w-5 h-5 text-blue-600" />
              <h2 className="text-lg font-bold text-slate-900">
                Multiple Case Identification &amp; Grouping
              </h2>
              <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-blue-50 text-blue-700 border border-blue-200">
                HR Verified Only
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Search similar complaints, manually group tickets under a Master Case ID, preserve original Ticket IDs,
              and review consolidated findings &amp; corrective actions.
            </p>
          </div>

          <div className="flex items-center gap-2 bg-slate-100 p-1 rounded-xl self-start">
            <button
              type="button"
              onClick={() => setActiveTab('identify')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                activeTab === 'identify' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Identify &amp; Group
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('master_cases')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition inline-flex items-center gap-1.5 ${
                activeTab === 'master_cases' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Master Cases
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-blue-100 text-blue-800">
                {activeMasterCases.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('audit')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition inline-flex items-center gap-1 ${
                activeTab === 'audit' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              Audit Log
            </button>
          </div>
        </div>

        {/* Metrics Strip */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
              Active Master Cases
            </span>
            <span className="text-xl font-extrabold text-slate-900 mt-0.5 block">{activeMasterCases.length}</span>
          </div>
          <div className="p-3 rounded-xl bg-blue-50/60 border border-blue-200">
            <span className="text-[10px] font-bold uppercase tracking-wider text-blue-700 block">
              Linked Reports
            </span>
            <span className="text-xl font-extrabold text-blue-900 mt-0.5 block">{totalLinkedReports}</span>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
              Single Cases (Ungrouped)
            </span>
            <span className="text-xl font-extrabold text-slate-900 mt-0.5 block">{singleCaseCount}</span>
          </div>
          <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200">
            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800 block">
              Potential Matches to Review
            </span>
            <span className="text-xl font-extrabold text-amber-900 mt-0.5 block">{potentialClusters.length}</span>
          </div>
        </div>

        {/* HR Governance Guardrail Banner */}
        <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex items-start gap-2">
          <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <span>
            <strong>HR Verification Required:</strong> Similar complaints are <strong>never</strong> automatically
            grouped or assigned the same root cause. HR must review, verify, and approve every Master Case grouping,
            while each original Ticket ID retains its independent investigation and Root Cause Analysis.
          </span>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`p-3 rounded-xl text-xs flex items-center justify-between gap-2 border ${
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
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ================================================================ */}
      {/* TAB 1: IDENTIFY & GROUP CASES                                    */}
      {/* ================================================================ */}
      {activeTab === 'identify' && (
        <div className="space-y-4">
          {/* Advisory Screening Panel */}
          {potentialClusters.length > 0 && (
            <div className="bg-white rounded-xl border border-amber-200 shadow-xs overflow-hidden">
              <button
                type="button"
                onClick={() => setShowCandidatesPanel((prev) => !prev)}
                className="w-full px-4 py-3 bg-amber-50/70 flex items-center justify-between text-left hover:bg-amber-50 transition"
              >
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                  <span className="text-xs font-bold text-amber-950">
                    Potential Similar Complaints Flagged for HR Review ({potentialClusters.length} candidate cluster
                    {potentialClusters.length > 1 ? 's' : ''})
                  </span>
                  <span className="hidden sm:inline text-[10px] font-semibold px-2 py-0.5 rounded bg-white text-amber-800 border border-amber-200">
                    Advisory only — not auto-grouped
                  </span>
                </div>
                {showCandidatesPanel ? (
                  <ChevronUp className="w-4 h-4 text-amber-700" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-amber-700" />
                )}
              </button>

              {showCandidatesPanel && (
                <div className="p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {potentialClusters.map((cluster) => (
                    <div
                      key={cluster.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-col justify-between gap-2.5 text-xs"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-bold text-slate-900 leading-snug">{cluster.label}</span>
                          <span className="shrink-0 px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                            {cluster.cases.length} reports
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-600 flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className="truncate">{cluster.location}</span>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {cluster.cases.map((c) => (
                            <span
                              key={c.id}
                              className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white text-blue-700 border border-slate-200"
                            >
                              {c.ticketId}
                            </span>
                          ))}
                        </div>
                        {cluster.sharedKeywords.length > 0 && (
                          <div className="text-[10px] text-slate-500">
                            Matching keywords: <strong className="text-slate-700">{cluster.sharedKeywords.join(', ')}</strong>
                          </div>
                        )}
                        <div className="text-[10px] text-slate-500">
                          Match basis: {cluster.matchBasis.join(' • ')} &bull; Hint:{' '}
                          <span className="font-semibold text-slate-700">{cluster.suggestedStatusHint}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleSelectCandidateCluster(cluster.cases)}
                        className="w-full py-1.5 px-3 rounded-lg bg-white hover:bg-blue-600 text-blue-700 hover:text-white border border-blue-200 font-semibold text-[11px] transition"
                      >
                        Select for HR Review
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Filter & Search Toolbar */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
              <Filter className="w-3.5 h-3.5 text-slate-500" />
              <span>Search &amp; Filter Grievance Records</span>
              <span className="ml-auto text-[11px] font-semibold text-slate-500">
                Showing {filteredCases.length} of {cases.length} reports
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-6 gap-2">
              <div className="md:col-span-2 relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Keywords, Ticket ID, issue, location, Master Case ID..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="py-1.5 px-2 text-xs rounded-lg border border-slate-300 bg-white font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="all">All Categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>

              <select
                value={locationFilter}
                onChange={(e) => setLocationFilter(e.target.value)}
                className="py-1.5 px-2 text-xs rounded-lg border border-slate-300 bg-white font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="all">All Locations</option>
                {uniqueLocations.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
                <option value="__unspecified__">Unspecified Location</option>
              </select>

              <select
                value={departmentFilter}
                onChange={(e) => setDepartmentFilter(e.target.value)}
                className="py-1.5 px-2 text-xs rounded-lg border border-slate-300 bg-white font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="all">All Departments</option>
                {departments.filter((d) => d.active).map((d) => (
                  <option key={d.id} value={d.name}>
                    {d.name}
                  </option>
                ))}
              </select>

              <div className="flex gap-1.5">
                <select
                  value={relationshipFilter}
                  onChange={(e) => setRelationshipFilter(e.target.value)}
                  className="flex-1 min-w-0 py-1.5 px-2 text-xs rounded-lg border border-slate-300 bg-white font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="all">All Relations</option>
                  <option value="Single Case">Single Case</option>
                  <option value="Similar Case">Similar Case</option>
                  <option value="Recurring Case">Recurring Case</option>
                </select>
                <button
                  type="button"
                  onClick={resetFilters}
                  title="Reset filters"
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-600 transition"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {([
                { id: 'all', label: 'All Tickets' },
                { id: 'ungrouped', label: 'Ungrouped Only (Single Case)' },
                { id: 'grouped', label: 'Linked to Master Case' },
              ] as const).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setGroupScopeFilter(opt.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
                    groupScopeFilter === opt.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Selection Action Bar */}
          {selectedCaseIds.length > 0 && (
            <div className="bg-slate-900 text-white rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-md">
              <div className="text-xs space-y-0.5">
                <div className="font-bold">
                  {selectedCaseIds.length} ticket(s) selected ({selectedUngroupedCases.length} ungrouped eligible)
                </div>
                <div className="text-[11px] text-slate-300 font-mono truncate max-w-xl">
                  {selectedCases.map((c) => c.ticketId).join(', ')}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={openCreateMasterModal}
                  disabled={selectedUngroupedCases.length < 2}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-bold transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Create Master Case
                </button>
                {activeMasterCases.length > 0 && (
                  <button
                    type="button"
                    onClick={() => openLinkExistingModal()}
                    disabled={selectedUngroupedCases.length < 1}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-bold transition"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    Link to Existing Master Case
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedCaseIds([])}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition"
                >
                  Clear
                </button>
              </div>
            </div>
          )}

          {/* Tickets Table */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-900 text-white uppercase tracking-wider text-[10px] font-semibold">
                    <th className="py-3 px-3 w-10">Select</th>
                    <th className="py-3 px-3">Ticket ID</th>
                    <th className="py-3 px-3">Reported Date</th>
                    <th className="py-3 px-3">Category &amp; Dept</th>
                    <th className="py-3 px-3">Location</th>
                    <th className="py-3 px-3">Complaint Summary</th>
                    <th className="py-3 px-3">Relationship</th>
                    <th className="py-3 px-3">Master Case</th>
                    <th className="py-3 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredCases.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-12 text-center text-slate-400">
                        No grievance records match your search or filter criteria.
                      </td>
                    </tr>
                  ) : (
                    filteredCases.map((c) => {
                      const isSelected = selectedCaseIds.includes(c.id);
                      const relStatus: CaseRelationshipStatus =
                        c.relationshipStatus || (c.masterCaseId ? 'Similar Case' : 'Single Case');
                      const linkedGroup = c.masterCaseId
                        ? masterCases.find((g) => g.id === c.masterCaseId)
                        : undefined;

                      return (
                        <tr
                          key={c.id}
                          className={`transition ${isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'}`}
                        >
                          <td className="py-3 px-3">
                            <button
                              type="button"
                              onClick={() => toggleSelectCase(c)}
                              disabled={Boolean(c.masterCaseId)}
                              title={
                                c.masterCaseId
                                  ? `Already linked to ${c.masterCaseCode}. Unlink inside Master Case first to regroup.`
                                  : 'Select ticket for grouping'
                              }
                              className={`p-1 rounded transition ${
                                c.masterCaseId
                                  ? 'text-slate-300 cursor-not-allowed'
                                  : isSelected
                                  ? 'text-blue-600'
                                  : 'text-slate-400 hover:text-blue-600'
                              }`}
                            >
                              {isSelected ? (
                                <CheckSquare className="w-4 h-4" />
                              ) : (
                                <Square className="w-4 h-4" />
                              )}
                            </button>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <span className="font-mono font-bold text-blue-700">{c.ticketId}</span>
                            <div className="text-[10px] text-slate-500 mt-0.5">{c.status} &bull; {c.priority}</div>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap text-slate-700 font-medium">
                            {c.dateReceived}
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-semibold text-slate-800">{c.complaintCategory}</div>
                            <div className="text-[10px] text-slate-500">{c.department}</div>
                          </td>
                          <td className="py-3 px-3 text-slate-600 max-w-[140px] truncate" title={c.location || ''}>
                            {c.location || <span className="italic text-slate-400">Unspecified</span>}
                          </td>
                          <td className="py-3 px-3 text-slate-700 max-w-[260px]">
                            <p className="line-clamp-2 leading-snug">{c.description}</p>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold border ${getRelationshipBadgeClasses(
                                relStatus
                              )}`}
                            >
                              {relStatus}
                            </span>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            {c.masterCaseCode && linkedGroup ? (
                              <button
                                type="button"
                                onClick={() => setActiveGroupId(linkedGroup.id)}
                                className="inline-flex items-center gap-1 font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-blue-50 text-blue-700 hover:bg-blue-600 hover:text-white border border-blue-200 transition"
                              >
                                <Layers className="w-3 h-3" />
                                {c.masterCaseCode} ({linkedGroup.linkedCaseIds.length})
                              </button>
                            ) : (
                              <span className="text-[11px] text-slate-400">—</span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onOpenCase(c)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold transition"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              Inspect
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================ */}
      {/* TAB 2: MASTER CASES OVERVIEW                                     */}
      {/* ================================================================ */}
      {activeTab === 'master_cases' && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-xs flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={masterSearch}
                onChange={(e) => setMasterSearch(e.target.value)}
                placeholder="Search Master Case ID, title, linked Ticket ID, category, location..."
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <select
              value={masterStatusFilter}
              onChange={(e) => setMasterStatusFilter(e.target.value)}
              className="py-1.5 px-2.5 text-xs rounded-lg border border-slate-300 bg-white font-medium"
            >
              <option value="all">All Relationship Statuses</option>
              <option value="Similar Case">Similar Case</option>
              <option value="Recurring Case">Recurring Case</option>
              <option value="Single Case">Single Case</option>
            </select>
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer select-none px-2">
              <input
                type="checkbox"
                checked={showDissolved}
                onChange={(e) => setShowDissolved(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              Show dissolved
            </label>
          </div>

          {filteredMasterCases.length === 0 ? (
            <div className="bg-white rounded-xl border border-dashed border-slate-300 p-12 text-center space-y-2">
              <FolderOpen className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-bold text-slate-700">No Master Cases yet</p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Go to the <strong>Identify &amp; Group</strong> tab to search similar complaints, manually select 2 or
                more tickets, and approve a new Master Case group.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('identify')}
                className="mt-2 px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
              >
                Go to Identify &amp; Group
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {filteredMasterCases.map((g) => (
                <div
                  key={g.id}
                  className={`bg-white rounded-xl border p-4 shadow-xs flex flex-col justify-between gap-3 ${
                    g.isDissolved ? 'border-slate-200 opacity-75' : 'border-slate-200 hover:border-blue-300 transition'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-900 text-white">
                          {g.masterCaseId}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold border ${getRelationshipBadgeClasses(
                            g.relationshipStatus
                          )}`}
                        >
                          {g.relationshipStatus}
                        </span>
                        {g.isDissolved && (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                            Dissolved
                          </span>
                        )}
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-blue-100 text-blue-800">
                        {g.linkedCaseIds.length} Linked Report{g.linkedCaseIds.length !== 1 ? 's' : ''}
                      </span>
                    </div>

                    <h3 className="text-sm font-bold text-slate-900">{g.title}</h3>

                    <div className="flex flex-wrap gap-1">
                      {g.linkedTicketIds.map((tid) => (
                        <span
                          key={tid}
                          className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200"
                        >
                          {tid}
                        </span>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600 pt-1">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-slate-400" />
                        {g.locations.length > 0 ? g.locations.join(', ') : 'Unspecified location'}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-slate-400" />
                        Updated {g.updatedAt.substring(0, 10)}
                      </span>
                    </div>

                    <div className="text-[11px] text-slate-500 flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span>
                        Verified by <strong>{g.verifiedBy}</strong> ({g.verifiedAt.substring(0, 10)})
                      </span>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    <span className="text-[10px] text-slate-500 truncate">
                      {g.categories.join(' • ')}
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveGroupId(g.id)}
                      className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Consolidated View
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ================================================================ */}
      {/* TAB 3: GROUPING AUDIT LOG                                        */}
      {/* ================================================================ */}
      {activeTab === 'audit' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Grouping &amp; Ungrouping Audit Trail</h3>
              <p className="text-xs text-slate-500">
                Immutable log of Master Case creation, linking, relationship updates, unlinking, and dissolution.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  placeholder="Filter logs..."
                  className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <button
                type="button"
                onClick={refreshAuditLogs}
                className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700"
              >
                Refresh
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 text-slate-600 uppercase tracking-wider text-[10px] font-bold border-b border-slate-200">
                  <th className="py-2.5 px-3">Timestamp</th>
                  <th className="py-2.5 px-3">Action</th>
                  <th className="py-2.5 px-3">Master / Ticket ID</th>
                  <th className="py-2.5 px-3">Actor</th>
                  <th className="py-2.5 px-3">Details &amp; Rationale</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {isLoadingAudit ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-400">
                      Loading grouping audit logs...
                    </td>
                  </tr>
                ) : filteredAuditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-400">
                      No grouping or ungrouping audit records found yet.
                    </td>
                  </tr>
                ) : (
                  filteredAuditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                        {log.timestamp}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`font-mono text-[10px] font-bold px-2 py-0.5 rounded border ${
                            log.action.includes('UNLINK') || log.action.includes('DISSOLVE')
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : log.action.includes('CREATE')
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-blue-50 text-blue-700 border-blue-200'
                          }`}
                        >
                          {log.action}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono font-bold text-slate-800 whitespace-nowrap">
                        {log.ticketId || '-'}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-semibold text-slate-800">{log.userName}</div>
                        <div className="text-[10px] text-slate-500">{log.userRole}</div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 max-w-lg leading-snug">
                        {log.details}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================================================================ */}
      {/* MODAL: CREATE NEW MASTER CASE                                    */}
      {/* ================================================================ */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={submitCreateMasterCase}
            className="bg-white rounded-2xl max-w-xl w-full shadow-2xl border border-slate-200 overflow-hidden"
          >
            <div className="bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Layers className="w-5 h-5 text-blue-400" />
                <div>
                  <h3 className="text-sm font-bold">Group Selected Tickets Under Master Case</h3>
                  <p className="text-[11px] text-slate-300">HR verification &amp; approval required</p>
                </div>
              </div>
              <button type="button" onClick={() => setShowCreateModal(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs max-h-[80vh] overflow-y-auto">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
                <span className="font-bold text-slate-700 block">
                  Preserved Individual Tickets ({selectedUngroupedCases.length}):
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {selectedUngroupedCases.map((c) => (
                    <span
                      key={c.id}
                      className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-white text-blue-700 border border-blue-200"
                    >
                      {c.ticketId}
                    </span>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Master Case ID *</label>
                  <input
                    type="text"
                    value={newMasterCode}
                    onChange={(e) => setNewMasterCode(e.target.value.toUpperCase())}
                    required
                    className="w-full px-3 py-2 font-mono font-bold rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Relationship Status *</label>
                  <select
                    value={newRelStatus}
                    onChange={(e) => setNewRelStatus(e.target.value as CaseRelationshipStatus)}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="Similar Case">Similar Case</option>
                    <option value="Recurring Case">Recurring Case</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Master Case Title / Issue Summary *</label>
                <input
                  type="text"
                  value={newMasterTitle}
                  onChange={(e) => setNewMasterTitle(e.target.value)}
                  required
                  placeholder="Describe the shared topic without asserting root cause..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">HR Verification Notes / Rationale</label>
                <textarea
                  rows={2}
                  value={newHrNotes}
                  onChange={(e) => setNewHrNotes(e.target.value)}
                  placeholder="Document why HR determined these tickets should be tracked under one Master Case..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <label className="flex items-start gap-2.5 p-3 bg-amber-50 border border-amber-200 rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={newVerifiedChecked}
                  onChange={(e) => setNewVerifiedChecked(e.target.checked)}
                  required
                  className="mt-0.5 rounded border-amber-400 text-blue-600 focus:ring-blue-500"
                />
                <span className="text-[11px] text-amber-950 leading-relaxed">
                  <strong>HR Verification &amp; Approval:</strong> I have reviewed these individual reports and approve
                  grouping them under <strong>{newMasterCode}</strong>. I understand each original Ticket ID remains
                  preserved and grouping does <strong>not</strong> classify them as having the same root cause.
                </span>
              </label>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 rounded-lg text-slate-600 hover:bg-slate-100 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingCreate || !newVerifiedChecked || !newMasterTitle.trim() || !newMasterCode.trim()}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold disabled:opacity-50 inline-flex items-center gap-1.5"
                >
                  <ShieldCheck className="w-4 h-4" />
                  {isSubmittingCreate ? 'Creating...' : 'Approve & Create Master Case'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* ================================================================ */}
      {/* MODAL: LINK TO EXISTING MASTER CASE                              */}
      {/* ================================================================ */}
      {showLinkModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={submitLinkExisting}
            className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden"
          >
            <div className="bg-indigo-700 text-white px-5 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Link2 className="w-5 h-5" />
                <div>
                  <h3 className="text-sm font-bold">Link Tickets to Existing Master Case</h3>
                  <p className="text-[11px] text-indigo-100">Original Ticket IDs remain preserved</p>
                </div>
              </div>
              <button type="button" onClick={() => setShowLinkModal(false)} className="text-indigo-200 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
                <span className="font-bold text-slate-700 block">
                  Tickets to Link ({selectedUngroupedCases.length}):
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {selectedUngroupedCases.map((c) => (
                    <span
                      key={c.id}
                      className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-white text-blue-700 border border-blue-200"
                    >
                      {c.ticketId}
                    </span>
                  ))}
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Select Master Case *</label>
                <select
                  value={targetMasterId}
                  onChange={(e) => {
                    setTargetMasterId(e.target.value);
                    const found = activeMasterCases.find((g) => g.id === e.target.value);
                    if (found) setLinkRelStatus(found.relationshipStatus);
                  }}
                  required
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  {activeMasterCases.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.masterCaseId} — {g.title} ({g.linkedCaseIds.length} linked)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Relationship Status</label>
                <select
                  value={linkRelStatus}
                  onChange={(e) => setLinkRelStatus(e.target.value as CaseRelationshipStatus)}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white font-semibold"
                >
                  <option value="Similar Case">Similar Case</option>
                  <option value="Recurring Case">Recurring Case</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">HR Notes / Rationale</label>
                <textarea
                  rows={2}
                  value={linkHrNotes}
                  onChange={(e) => setLinkHrNotes(e.target.value)}
                  placeholder="Optional reason for linking these tickets..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <label className="flex items-start gap-2.5 p-3 bg-amber-50 border border-amber-200 rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={linkVerifiedChecked}
                  onChange={(e) => setLinkVerifiedChecked(e.target.checked)}
                  required
                  className="mt-0.5 rounded border-amber-400 text-indigo-600 focus:ring-indigo-500"
                />
                <span className="text-[11px] text-amber-950 leading-relaxed">
                  I verify as HR that these tickets should be linked under the selected Master Case without merging
                  their individual root cause analyses.
                </span>
              </label>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowLinkModal(false)}
                  className="px-4 py-2 rounded-lg text-slate-600 hover:bg-slate-100 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingLink || !linkVerifiedChecked}
                  className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold disabled:opacity-50"
                >
                  {isSubmittingLink ? 'Linking...' : 'Approve & Link Tickets'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Consolidated Master Case Detail Modal */}
      <MasterCaseDetailModal
        group={activeGroup}
        isOpen={Boolean(activeGroup)}
        onClose={() => setActiveGroupId(null)}
        onAddMoreReports={() => {
          setActiveGroupId(null);
          setActiveTab('identify');
          setGroupScopeFilter('ungrouped');
        }}
      />
    </div>
  );
};
