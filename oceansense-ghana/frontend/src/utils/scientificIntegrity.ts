export function formatProvenanceLabel(provenanceType?: string | null): string {
  switch (provenanceType) {
    case "simulated_demo":
      return "Simulated demonstration";
    case "manually_entered":
      return "Manually entered";
    case "external_dataset":
      return "Imported external dataset";
    case "instrument_generated":
      return "Instrument-generated";
    default:
      return provenanceType ? provenanceType.replace(/_/g, " ") : "Unspecified source";
  }
}

export function formatVerificationLabel(
  status?: string | null,
  provenanceType?: string | null
): string {
  if (provenanceType === "simulated_demo" && status === "validated") {
    return "Reviewed for demonstration";
  }
  switch (status) {
    case "validated":
      return "Reviewed / Approved";
    case "under_review":
      return "Under review";
    case "unreviewed":
      return "Unreviewed";
    case "rejected":
      return "Rejected";
    default:
      return status ? status.replace(/_/g, " ") : "Unknown";
  }
}

export function formatUtcDateTime(iso?: string | null): string {
  if (!iso) return "No observation date";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return (
    d.toLocaleString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "UTC",
      hour12: false,
    }) + " UTC"
  );
}

export function formatUtcTime(date: Date | null): string {
  if (!date) return "—";
  return (
    date.toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      timeZone: "UTC",
      hour12: false,
    }) + " UTC"
  );
}

export interface DataFreshnessInfo {
  label:
    | "Recently updated"
    | "Data is ageing"
    | "No recent observations"
    | "Synchronisation unavailable";
  cls: string;
}

export function getDataFreshnessStatus(
  latestObsIso?: string | null,
  syncError?: boolean
): DataFreshnessInfo {
  if (syncError) {
    return {
      label: "Synchronisation unavailable",
      cls: "bg-red-100 text-red-900",
    };
  }
  if (!latestObsIso) {
    return {
      label: "No recent observations",
      cls: "bg-slate-100 text-slate-700",
    };
  }
  const ts = new Date(latestObsIso).getTime();
  if (Number.isNaN(ts)) {
    return {
      label: "No recent observations",
      cls: "bg-slate-100 text-slate-700",
    };
  }
  const ageDays = (Date.now() - ts) / (1000 * 60 * 60 * 24);
  if (ageDays <= 14) {
    return {
      label: "Recently updated",
      cls: "bg-emerald-100 text-emerald-900",
    };
  }
  if (ageDays <= 60) {
    return {
      label: "Data is ageing",
      cls: "bg-amber-100 text-amber-900",
    };
  }
  return {
    label: "No recent observations",
    cls: "bg-slate-100 text-slate-700",
  };
}
