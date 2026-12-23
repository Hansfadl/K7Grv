import { GrievanceCase, MasterCaseGroup } from '../types';

const STOP_WORDS = new Set([
  // Indonesian
  'dan', 'yang', 'di', 'ke', 'dari', 'untuk', 'dengan', 'pada', 'adalah', 'ini', 'itu',
  'tidak', 'ada', 'juga', 'atau', 'karena', 'oleh', 'akan', 'telah', 'sudah', 'belum',
  'saya', 'kami', 'kita', 'mereka', 'dia', 'nya', 'saat', 'hari', 'bulan', 'tahun',
  'dalam', 'secara', 'lebih', 'kurang', 'bisa', 'dapat', 'harus', 'bahwa', 'agar',
  'serta', 'namun', 'tetapi', 'tapi', 'jadi', 'jika', 'bila', 'kalau', 'seperti',
  'semua', 'setiap', 'beberapa', 'masih', 'sangat', 'terjadi', 'terkait', 'tentang',
  'melalui', 'tanpa', 'hanya', 'antara', 'sehingga', 'kembali', 'lain', 'lainnya',
  'para', 'oleh', 'buat', 'bukan', 'masalah', 'keluhan', 'kasus', 'laporan', 'mohon',
  'tolong', 'diminta', 'pihak', 'bagian', 'kerja', 'karyawan', 'pekerja',
  // English
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'have', 'has', 'had', 'were',
  'was', 'are', 'but', 'not', 'you', 'your', 'our', 'their', 'they', 'them', 'been',
  'will', 'would', 'could', 'should', 'about', 'after', 'before', 'into', 'over',
  'under', 'during', 'issue', 'case', 'report', 'complaint', 'staff', 'employee',
  'please', 'regarding', 'very', 'more', 'some', 'such', 'only', 'also', 'when',
]);

/**
 * Extracts meaningful lowercase keywords (length >= 3) from text fields for
 * similarity screening. Does NOT determine root cause.
 */
export function extractKeywords(text?: string | null): string[] {
  if (!text) return [];
  const cleaned = String(text)
    .toLowerCase()
    .replace(/[^a-z0-9\s/-]/g, ' ')
    .replace(/[/-]/g, ' ');

  const tokens = cleaned
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t) && !/^\d+$/.test(t));

  return Array.from(new Set(tokens));
}

export interface CaseMatchReason {
  score: number;
  sharedKeywords: string[];
  sameCategory: boolean;
  sameLocation: boolean;
  sameDepartment: boolean;
  reasons: string[];
}

/**
 * Evaluates surface-level similarity between two grievance reports purely to
 * assist HR screening. Never classifies them as having the same root cause.
 */
export function computeCaseMatchReasons(base: GrievanceCase, other: GrievanceCase): CaseMatchReason {
  const baseText = `${base.complaintCategory || ''} ${base.location || ''} ${base.description || ''}`;
  const otherText = `${other.complaintCategory || ''} ${other.location || ''} ${other.description || ''}`;

  const baseKw = new Set(extractKeywords(baseText));
  const otherKw = extractKeywords(otherText);
  const sharedKeywords = otherKw.filter((k) => baseKw.has(k));

  const sameCategory =
    Boolean(base.complaintCategory) &&
    Boolean(other.complaintCategory) &&
    base.complaintCategory.trim().toLowerCase() === other.complaintCategory.trim().toLowerCase();

  const baseLoc = (base.location || '').trim().toLowerCase();
  const otherLoc = (other.location || '').trim().toLowerCase();
  const sameLocation = Boolean(baseLoc && otherLoc && (baseLoc === otherLoc || baseLoc.includes(otherLoc) || otherLoc.includes(baseLoc)));

  const sameDepartment =
    Boolean(base.department) &&
    Boolean(other.department) &&
    base.department.trim().toLowerCase() === other.department.trim().toLowerCase();

  let score = 0;
  const reasons: string[] = [];

  if (sameCategory) {
    score += 35;
    reasons.push(`Same category (${base.complaintCategory})`);
  }
  if (sameLocation) {
    score += 30;
    reasons.push(`Same/nearby location (${other.location})`);
  }
  if (sameDepartment) {
    score += 15;
    reasons.push(`Same department (${base.department})`);
  }
  if (sharedKeywords.length > 0) {
    const kwScore = Math.min(sharedKeywords.length * 8, 32);
    score += kwScore;
    reasons.push(`Shared keywords: ${sharedKeywords.slice(0, 5).join(', ')}`);
  }

  return {
    score: Math.min(100, score),
    sharedKeywords: sharedKeywords.slice(0, 8),
    sameCategory,
    sameLocation,
    sameDepartment,
    reasons,
  };
}

export interface SimilarityCandidateCluster {
  id: string;
  label: string;
  category: string;
  location: string;
  department: string;
  cases: GrievanceCase[];
  sharedKeywords: string[];
  matchBasis: string[];
  suggestedStatusHint: 'Similar Case' | 'Recurring Case';
}

/**
 * Identifies candidate clusters of potentially similar/recurring reports for
 * HR review. Strictly read-only advisory output — requires manual HR approval
 * before any Master Case grouping occurs.
 */
export function findPotentialSimilarClusters(cases: GrievanceCase[]): SimilarityCandidateCluster[] {
  const ungrouped = cases.filter((c) => !c.masterCaseId);
  if (ungrouped.length < 2) return [];

  const visited = new Set<string>();
  const clusters: SimilarityCandidateCluster[] = [];

  for (let i = 0; i < ungrouped.length; i++) {
    const seed = ungrouped[i];
    if (visited.has(seed.id)) continue;

    const group: GrievanceCase[] = [seed];
    const kwCounts: Record<string, number> = {};
    const basisSet = new Set<string>();

    for (let j = i + 1; j < ungrouped.length; j++) {
      const candidate = ungrouped[j];
      if (visited.has(candidate.id)) continue;

      const match = computeCaseMatchReasons(seed, candidate);
      // Require meaningful overlap: same category + (dept/location/keywords) OR strong keyword + location overlap
      const isCandidate =
        (match.sameCategory && (match.sameLocation || match.sameDepartment || match.sharedKeywords.length >= 2)) ||
        (match.sameLocation && match.sharedKeywords.length >= 2) ||
        match.sharedKeywords.length >= 4;

      if (isCandidate) {
        group.push(candidate);
        match.sharedKeywords.forEach((k) => {
          kwCounts[k] = (kwCounts[k] || 0) + 1;
        });
        if (match.sameCategory) basisSet.add('Category');
        if (match.sameLocation) basisSet.add('Location');
        if (match.sameDepartment) basisSet.add('Department');
        if (match.sharedKeywords.length > 0) basisSet.add('Keywords');
      }
    }

    if (group.length >= 2) {
      group.forEach((c) => visited.add(c.id));
      const sortedDates = group.map((c) => c.dateReceived).filter(Boolean).sort();
      const firstDate = sortedDates[0] ? new Date(`${sortedDates[0]}T12:00:00`).getTime() : 0;
      const lastDate = sortedDates[sortedDates.length - 1]
        ? new Date(`${sortedDates[sortedDates.length - 1]}T12:00:00`).getTime()
        : 0;
      const spanDays = firstDate && lastDate ? Math.round((lastDate - firstDate) / 86400000) : 0;

      const topKeywords = Object.entries(kwCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map(([k]) => k);

      const locations = Array.from(new Set(group.map((c) => (c.location || '').trim()).filter(Boolean)));
      const locationLabel = locations.length === 1 ? locations[0] : locations.length > 1 ? `${locations[0]} (+${locations.length - 1})` : 'Unspecified location';

      clusters.push({
        id: `cand-${seed.id}`,
        label: `${seed.complaintCategory} — ${seed.department}`,
        category: seed.complaintCategory,
        location: locationLabel,
        department: seed.department,
        cases: group.sort((a, b) => (b.dateReceived || '').localeCompare(a.dateReceived || '')),
        sharedKeywords: topKeywords,
        matchBasis: Array.from(basisSet),
        // Pure hint for HR convenience; never applied automatically
        suggestedStatusHint: spanDays >= 14 || group.some((c) => c.status === 'Closed') ? 'Recurring Case' : 'Similar Case',
      });
    }
  }

  return clusters.sort((a, b) => b.cases.length - a.cases.length);
}

/**
 * Generates a unique, human-readable Master Case ID (e.g. MGRV-2026-0001).
 */
export function generateMasterCaseCode(existingGroups: MasterCaseGroup[]): string {
  const year = new Date().getFullYear();
  const prefix = `MGRV-${year}-`;
  let maxSeq = 0;

  for (const g of existingGroups) {
    if (g.masterCaseId && g.masterCaseId.startsWith(prefix)) {
      const suffix = parseInt(g.masterCaseId.slice(prefix.length), 10);
      if (!isNaN(suffix) && suffix > maxSeq) {
        maxSeq = suffix;
      }
    }
  }

  return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
}

/**
 * Extracts unique non-empty locations from cases for filtering.
 */
export function getUniqueLocations(cases: GrievanceCase[]): string[] {
  const map = new Map<string, string>();
  cases.forEach((c) => {
    const raw = (c.location || '').trim();
    if (raw) {
      const key = raw.toLowerCase();
      if (!map.has(key)) map.set(key, raw);
    }
  });
  return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
}
