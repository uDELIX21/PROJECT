"""CLI helper to seed or clear demonstration data."""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

from app.database import Base, SessionLocal, engine
from app.seed_demo import clear_demonstration_data, seed_demonstration_data


def main() -> int:
    parser = argparse.ArgumentParser(description="Manage OceanSense Ghana demonstration dataset.")
    parser.add_argument("action", choices=["seed", "clear"], help="Seed or clear demonstration data")
    args = parser.parse_args()

    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        if args.action == "seed":
            res = seed_demonstration_data(db)
            print("Demonstration data seeded:", res)
        else:
            res = clear_demonstration_data(db)
            print("Demonstration data cleared:", res)
    finally:
        db.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
