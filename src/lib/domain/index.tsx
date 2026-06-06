/**
 * Shared Domain Context (Phase 3).
 *
 * Lightweight in-memory store providing read-only access to operational
 * entities — Bookings, Patients, Visits, Consents, Packages, Incidents.
 *
 * Goals:
 *   - Reusable across portals (admin / consumer / worker).
 *   - Route-independent: screens read entities by id, not by URL params.
 *   - Foundation for future workflow orchestration; intentionally minimal —
 *     NOT a global state management layer.
 */
import { createContext, useContext, useMemo, type ReactNode } from "react";
import {
  ACTIVE_VISITS, CLINICAL_CASES, COMPLAINTS, CONSENTS,
  DISPUTES, INCIDENTS, PATIENTS, PAYOUTS,
  resolvePatientIdByName,
  type Patient,
} from "@/lib/mock-data";
import { OrchestrationProvider } from "@/lib/orchestration";

// ---------------------------------------------------------------- Entity types
export interface BookingEntity {
  id: string;
  /** Phase 8D — stable patient identity (resolved from name at projection
   *  time). Optional so legacy/free-text patient references degrade safely. */
  patientId?: string;
  patientName: string;
  nurseName: string;
  service: string;
  area: string;
  startedAt: string;
  duration: string;
  rawStatus: string;
}

export interface VisitEntity extends BookingEntity {}

export interface ConsentEntity {
  id: string;
  patientId?: string;
  patientName: string;
  type: string;
  version: string;
  rawStatus: string;
  signedAt: string;
}

export interface IncidentEntity {
  id: string;
  patientId?: string;
  title: string;
  severity: "low" | "medium" | "high" | "critical";
  rawStatus: string;
  reporter: string;
  assigned: string;
  createdAt: string;
}

export interface PackageEntity {
  id: string;
  name: string;
  rawStatus: string;
}

// ---------------------------------------------------------------- Context
interface DomainState {
  bookings: BookingEntity[];
  visits: VisitEntity[];
  patients: Patient[];
  consents: ConsentEntity[];
  incidents: IncidentEntity[];
  packages: PackageEntity[];

  getBooking: (id: string) => BookingEntity | undefined;
  getPatient: (nameOrId: string) => Patient | undefined;
  getVisitsForPatient: (patientName: string) => VisitEntity[];
  getConsentsForPatient: (patientName: string) => ConsentEntity[];
  getIncidentsForPatient: (patientName: string) => IncidentEntity[];

  // Phase 8D — identity-safe accessors (preferred for consumer continuity).
  getVisitsForPatientId: (patientId: string) => VisitEntity[];
  getConsentsForPatientId: (patientId: string) => ConsentEntity[];
  getIncidentsForPatientId: (patientId: string) => IncidentEntity[];
}

const DomainCtx = createContext<DomainState | null>(null);

export function DomainProvider({ children }: { children: ReactNode }) {
  const value = useMemo<DomainState>(() => {
    const bookings: BookingEntity[] = ACTIVE_VISITS.map(v => ({
      id: v.id,
      patientId: resolvePatientIdByName(v.patient),
      patientName: v.patient, nurseName: v.nurse, service: v.service,
      area: v.area, startedAt: v.started, duration: v.duration, rawStatus: v.status,
    }));
    const visits = bookings;
    const consents: ConsentEntity[] = CONSENTS.map(c => ({
      id: c.id,
      patientId: resolvePatientIdByName(c.patient),
      patientName: c.patient, type: c.type, version: c.version,
      rawStatus: c.status, signedAt: c.signedAt,
    }));
    const incidentsFromClinical: IncidentEntity[] = CLINICAL_CASES.map(c => ({
      id: c.id,
      patientId: resolvePatientIdByName(c.patient),
      title: `${c.issue} — ${c.patient}`,
      severity: c.severity as IncidentEntity["severity"],
      rawStatus: "open", reporter: c.nurse, assigned: "Clinical Desk",
      createdAt: c.raised,
    }));
    const incidentsFromOps: IncidentEntity[] = INCIDENTS.map(i => ({
      id: i.id, title: i.title, severity: i.severity as IncidentEntity["severity"],
      rawStatus: i.status, reporter: i.reporter, assigned: i.assigned,
      createdAt: i.created,
    }));
    const incidents = [...incidentsFromClinical, ...incidentsFromOps];

    const packages: PackageEntity[] = [
      { id: "PKG-101", name: "Geriatric Care Plus",    rawStatus: "active"  },
      { id: "PKG-102", name: "Post-Op Recovery 14d",   rawStatus: "active"  },
      { id: "PKG-103", name: "Palliative Live-In",     rawStatus: "on_hold" },
      { id: "PKG-104", name: "Diabetes Monitoring",    rawStatus: "pending" },
    ];

    // Phase 8D — name → id index used by identity-safe accessors to keep
    // continuity rendering stable even when records were authored with only
    // a display name (legacy seeds, free-text booking requests).
    const idByName = new Map(PATIENTS.map(p => [p.name, p.id] as const));
    const idFor = (name: string) => idByName.get(name);

    return {
      bookings, visits, patients: PATIENTS, consents, incidents, packages,
      getBooking:  (id) => bookings.find(b => b.id === id),
      getPatient:  (k)  => PATIENTS.find(p => p.id === k || p.name === k),
      getVisitsForPatient:    (n) => visits.filter(v => v.patientName === n),
      getConsentsForPatient:  (n) => consents.filter(c => c.patientName === n),
      getIncidentsForPatient: (n) => incidents.filter(i => i.title.includes(n)),
      getVisitsForPatientId:   (id) => visits.filter(v => (v.patientId ?? idFor(v.patientName)) === id),
      getConsentsForPatientId: (id) => consents.filter(c => (c.patientId ?? idFor(c.patientName)) === id),
      getIncidentsForPatientId: (id) => {
        const patient = PATIENTS.find(p => p.id === id);
        return incidents.filter(i => {
          if (i.patientId) return i.patientId === id;
          return patient ? i.title.includes(patient.name) : false;
        });
      },
    };
  }, []);

  return (
    <DomainCtx.Provider value={value}>
      <OrchestrationProvider>{children}</OrchestrationProvider>
    </DomainCtx.Provider>
  );
}

function useDomainCtx(): DomainState {
  const ctx = useContext(DomainCtx);
  if (!ctx) throw new Error("useDomain must be used within <DomainProvider>");
  return ctx;
}

// Public hooks ----------------------------------------------------------------
export const useBookings = () => useDomainCtx().bookings;
export const useVisits   = () => useDomainCtx().visits;
export const usePatients = () => useDomainCtx().patients;
export const useConsents = () => useDomainCtx().consents;
export const useIncidents= () => useDomainCtx().incidents;
export const usePackages = () => useDomainCtx().packages;

/**
 * Phase 8C — ownership-aware patient selector.
 *
 * Scopes the patient roster to the authenticated consumer so the family
 * surface only renders the patients the account actually manages. Falls
 * back to the full roster when no ownerId is provided so reused widgets
 * on shared operational surfaces keep working.
 */
export const useConsumerPatients = (ownerId: string | null | undefined) => {
  const all = useDomainCtx().patients;
  return useMemo(
    () => (ownerId ? all.filter(p => (p as any).ownerId === ownerId) : all),
    [all, ownerId],
  );
};

export const useBooking          = (id: string)   => useDomainCtx().getBooking(id);
export const usePatient          = (k: string)    => useDomainCtx().getPatient(k);
export const usePatientVisits    = (name: string) => useDomainCtx().getVisitsForPatient(name);
export const usePatientConsents  = (name: string) => useDomainCtx().getConsentsForPatient(name);
export const usePatientIncidents = (name: string) => useDomainCtx().getIncidentsForPatient(name);

/**
 * Phase 8D — identity-safe patient continuity hooks.
 *
 * Prefer these over the name-based variants when the caller already has
 * the patient id in hand (consumer patient cards, journey timelines). The
 * underlying selector still resolves through a name → id index so legacy
 * records authored before id propagation keep linking correctly.
 */
export const usePatientVisitsById    = (id: string | null | undefined): VisitEntity[] => {
  const ctx = useDomainCtx();
  return id ? ctx.getVisitsForPatientId(id) : [];
};
export const usePatientConsentsById  = (id: string | null | undefined): ConsentEntity[] => {
  const ctx = useDomainCtx();
  return id ? ctx.getConsentsForPatientId(id) : [];
};
export const usePatientIncidentsById = (id: string | null | undefined): IncidentEntity[] => {
  const ctx = useDomainCtx();
  return id ? ctx.getIncidentsForPatientId(id) : [];
};

/** Aggregate counts used by operational dashboards. */
export function useDomainSummary() {
  const d = useDomainCtx();
  return {
    activeBookings: d.bookings.length,
    patients:       d.patients.length,
    pendingConsents:d.consents.filter(c => c.rawStatus === "blocked").length,
    openIncidents:  d.incidents.filter(i => i.rawStatus !== "resolved").length,
    activePackages: d.packages.filter(p => p.rawStatus === "active").length,
  };
}

// Re-export pay/dispute/complaint mock collections for screens that bind them
// without redefining shape — kept here so consumers only import from /domain.
export const ADMIN_PAYOUTS    = PAYOUTS;
export const ADMIN_DISPUTES   = DISPUTES;
export const ADMIN_COMPLAINTS = COMPLAINTS;
