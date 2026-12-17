# OceanSense Ghana — User Guide

## 1. Public Users (No Account Required)
- **Public Dashboard**: View total validated observations, monitoring locations, reported/verified incidents, recent approved records, and water-quality trends. Any demonstration records are explicitly labeled **SIMULATED**.
- **Locations & Map**: Explore Ghanaian coastal monitoring sites on the interactive Leaflet map. If internet access is unavailable, an offline fallback list with exact coordinates is automatically displayed.
- **Report Incident**: Submit marine pollution or environmental incident reports with optional coordinates, private contact info, and a photo/PDF attachment (JPG, PNG, WEBP, PDF up to 5 MB). Save the generated `OSG-YYYY-XXXXXX` reference number to track review progress.
- **Analysis & Reports**: Filter validated observations by date, location, and source, inspect charts, and review rule-based screening flags (clearly distinguished from confirmed scientific anomalies).
- **Learn (SDG 14)**: Read accessible scientific explanations of SDG 14, ocean acidification chemistry, water-quality parameters, and marine pollution.

## 2. Researchers (Authenticated)
- Sign in via **Researcher / Admin Sign In**.
- **Observations**: Enter new water-quality measurements (pH, temperature in °C, salinity in PSU, dissolved oxygen in mg/L) with instrument, method, and provenance. New records always start as **Unreviewed**.
- **Verification & Audit Trail**: Search, filter, sort, edit unvalidated records, and update verification status (`Unreviewed`, `Under review`, `Validated`, `Rejected`). Every change is recorded in the observation audit trail.
- **Incident Review**: Inspect public incident submissions, download attached evidence, add internal staff notes, and update incident status (`Submitted`, `Under review`, `Verified`, `Rejected`, `Resolved`).
- **CSV Exports & Print**: Export filtered observations or incidents as CSV files, or print clean report views.

## 3. Administrators (Authenticated)
- Includes all Researcher permissions, plus:
  - **User Management**: Create, suspend, and reactivate Researcher/Admin accounts.
  - **System Audit Logs**: Review security and data-modification events.
  - **Backup & Restore**: Create and restore full local backups of `oceansense.db` and `data/uploads/`.
  - **Demonstration Data**: Seed or remove `SIMULATED` demonstration records before live deployment.
