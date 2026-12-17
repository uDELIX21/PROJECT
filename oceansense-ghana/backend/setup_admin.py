"""Secure initial administrator account setup script.

Usage (interactive):
    python setup_admin.py

Usage (non-interactive for automated setup):
    python setup_admin.py --name "Admin Name" --email "admin@example.org" --password "..."
"""
from __future__ import annotations

import argparse
import getpass
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from app.database import Base, SessionLocal, engine
from app.models import SystemAuditLog, User
from app.security import hash_password

OptionalError = str | None


def validate_email(email: str) -> bool:
    return bool(re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", email))


def validate_password(password: str) -> OptionalError:
    if len(password) < 8:
        return "Password must be at least 8 characters long."
    if not any(c.isdigit() for c in password):
        return "Password must include at least one number."
    if not any(c.isalpha() for c in password):
        return "Password must include at least one letter."
    return None


def create_admin(full_name: str, email: str, password: str) -> int:
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        normalized_email = email.strip().lower()
        existing = db.query(User).filter(User.email == normalized_email).first()
        if existing:
            print(f"[OceanSense] An account with email '{normalized_email}' already exists (role={existing.role}).")
            return 1

        admin = User(
            full_name=full_name.strip(),
            email=normalized_email,
            password_hash=hash_password(password),
            role="admin",
            account_status="active",
        )
        db.add(admin)
        db.flush()
        db.add(
            SystemAuditLog(
                user_id=admin.id,
                action="ADMIN_BOOTSTRAP_CREATED",
                affected_record=f"user:{admin.id}",
                description=f"Initial administrator account {normalized_email} created via setup_admin.py.",
            )
        )
        db.commit()
        print(f"[OceanSense] Administrator account created successfully for {normalized_email}.")
        return 0
    finally:
        db.close()


def main() -> int:
    parser = argparse.ArgumentParser(description="Create an initial OceanSense Ghana administrator account.")
    parser.add_argument("--name", help="Administrator full name")
    parser.add_argument("--email", help="Administrator email address")
    parser.add_argument("--password", help="Administrator password (min 8 chars, letters + numbers)")
    args = parser.parse_args()

    print("=== OceanSense Ghana — Administrator Setup ===")
    full_name = (args.name or input("Full Name: ")).strip()
    if len(full_name) < 2:
        print("Error: Full name must be at least 2 characters.")
        return 1

    email = (args.email or input("Administrator Email: ")).strip().lower()
    if not validate_email(email):
        print("Error: Please provide a valid email address.")
        return 1

    if args.password:
        password = args.password
    else:
        password = getpass.getpass("Password (min 8 chars, include letter + number): ")
        confirm = getpass.getpass("Confirm Password: ")
        if password != confirm:
            print("Error: Passwords do not match.")
            return 1

    pw_err = validate_password(password)
    if pw_err:
        print(f"Error: {pw_err}")
        return 1

    return create_admin(full_name=full_name, email=email, password=password)


if __name__ == "__main__":
    raise SystemExit(main())
