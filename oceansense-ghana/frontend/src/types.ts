export type UserRole = "public" | "researcher" | "admin";

export interface User {
  id: number;
  full_name: string;
  email: string;
  role: UserRole;
  account_status: "active" | "suspended";
  created_at: string;
}

export interface ObservationBrief {
  id: number;
  observation_code: string;
  observation_date: string;
  ph: number | null;
  temperature: number | null;
  salinity: number | null;
  dissolved_oxygen: number | null;
  provenance_type: string;
  verification_status: string;
}

export interface MonitoringLocation {
  id: number;
  location_name: string;
  region: string;
  description: string;
  latitude: number;
  longitude: number;
  is_demonstration: boolean;
  has_active_sensor: boolean;
  sampling_frequency?: string | null;
  next_expected_at?: string | null;
  organization_id?: number | null;
  visibility?: "public" | "private";
  created_at: string;
  observation_count: number;
  latest_approved_observation: ObservationBrief | null;
}

export interface Observation {
  id: number;
  observation_code: string;
  location_id: number;
  location_name: string;
  region: string;
  location_is_demonstration: boolean;
  latitude: number | null;
  longitude: number | null;
  observation_date: string;
  ph: number | null;
  temperature: number | null;
  salinity: number | null;
  dissolved_oxygen: number | null;
  measurement_method: string;
  instrument: string;
  calibration_date?: string | null;
  sampling_depth_m?: number | null;
  collection_conditions?: string | null;
  qc_status?: string;
  ph_scale?: string | null;
  sensor_id?: string | null;
  do_method?: string | null;
  measurement_uncertainty?: string | null;
  data_source: string;
  provenance_type: "manually_entered" | "external_dataset" | "instrument_generated" | "simulated_demo";
  researcher_id: number | null;
  researcher_name: string | null;
  verification_status: "unreviewed" | "under_review" | "validated" | "rejected";
  notes: string | null;
  anomaly_flags: string[];
  created_at: string;
  updated_at: string;
}

export interface ObservationAudit {
  id: number;
  observation_id: number;
  user_id: number | null;
  user_name: string | null;
  action: string;
  previous_values: string | null;
  new_values: string | null;
  created_at: string;
}

export interface Attachment {
  id: number;
  original_filename: string;
  file_type: string;
  file_size_bytes: number;
  uploaded_at: string;
}

export interface IncidentPublic {
  id: number;
  reference_number: string;
  title: string;
  category: string;
  description: string;
  location_description: string;
  latitude: number | null;
  longitude: number | null;
  incident_date: string;
  status: "submitted" | "under_review" | "verified" | "rejected" | "resolved";
  linked_parent_ref?: string | null;
  is_demonstration: boolean;
  attachments: Attachment[];
  created_at: string;
  updated_at: string;
}

export interface IncidentAdmin extends IncidentPublic {
  contact_information: string | null;
  reviewer_id: number | null;
  reviewer_name: string | null;
  internal_notes: string | null;
}

export interface CoastalAdvisory {
  active: boolean;
  severity: "info" | "warning" | "critical";
  title: string;
  message: string;
  updated_at: string | null;
  updated_by: string | null;
}

export interface PublicSummary {
  counts: {
    approved_observations: number;
    real_approved_observations?: number;
    simulated_approved_observations: number;
    monitoring_locations: number;
    demonstration_locations: number;
    reported_incidents: number;
    verified_incidents: number;
  };
  include_simulated?: boolean;
  latest_observation_at?: string | null;
  recent_observations: Observation[];
  recent_incidents: IncidentPublic[];
  water_quality_trends: {
    date: string;
    observation_date?: string;
    observation_code: string;
    location_name: string;
    ph: number | null;
    temperature: number | null;
    salinity: number | null;
    dissolved_oxygen: number | null;
    measurement_method?: string;
    instrument?: string;
    data_source?: string;
    provenance_type?: string;
    verification_status?: string;
    is_simulated: boolean;
  }[];
  has_sufficient_trend_data: boolean;
  active_advisory?: CoastalAdvisory;
}

export interface SystemAudit {
  id: number;
  user_id: number | null;
  user_name: string | null;
  action: string;
  affected_record: string;
  description: string;
  created_at: string;
}

export interface BackupInfo {
  filename: string;
  size_bytes: number;
  created_at: string;
}

export interface CommunityMessage {
  id: number;
  user_id: number | null;
  author_name: string;
  author_role: string;
  topic: string;
  reply_to_id: number | null;
  reply_to_author: string | null;
  linked_ref: string | null;
  is_pinned: boolean;
  helpful_count: number;
  liked_by_me: boolean;
  body: string;
  created_at: string;
}

export interface CommunityParticipant {
  id: number;
  full_name: string;
  role: string;
}

export interface IncidentHistoryItem {
  id: number;
  action: string;
  summary: string;
  actor_role?: string | null;
  timestamp: string;
}

export interface IncidentHistoryResponse {
  reference_number: string;
  linked_parent_ref?: string | null;
  linked_duplicates: string[];
  timeline: IncidentHistoryItem[];
}
