# OceanSense Ghana — Administrator Setup & Security Guide

## Creating the First Administrator Account
OceanSense Ghana does **not** include a hardcoded default administrator password and does **not** allow public self-registration for Researcher or Administrator accounts.

Run the secure setup script after installing backend dependencies:
```bat
cd C:\OceanSenseGhana\backend
.venv\Scripts\activate
alembic upgrade head
python setup_admin.py
```
You will be prompted for:
- **Administrator Full Name**
- **Administrator Email**
- **Password** (minimum 8 characters, including at least one letter and one number; hidden input)

## Creating Researcher & Additional Admin Accounts
1. Sign in to the web interface via **Researcher / Admin Sign In**.
2. Open the **Admin & Review** tab.
3. Use **User Account Management** to create Researcher or Administrator accounts, or suspend/reactivate existing accounts.

## Local Backups & Restoration
- In **Admin & Review → Database & Uploads Backup**, click **Create Backup Now**.
- Backups are saved as timestamped ZIP archives in `data\backups\` containing a consistent SQLite snapshot (`oceansense.db`) and all uploaded evidence files (`uploads\`).
- To restore, click **Restore** next to any backup archive.
