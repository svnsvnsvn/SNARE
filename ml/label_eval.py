"""
Blind local labeling tool for SNARE evaluation.

Shows shuffled ads one at a time WITHOUT revealing whether the models flagged
them. Saves progress after every label to data/eval_labels.csv so you can quit
anytime and pick right back up.

Usage:
    .venv/bin/python -m ml.label_eval           # label ads interactively
    .venv/bin/python -m ml.label_eval --report  # compare flagged vs random unpicked
"""

import argparse
import csv
import json
import os
from collections import Counter
from typing import Dict

QUEUE_PATH = "data/eval_queue.json"
KEY_PATH = "data/eval_key.json"
LABELS_PATH = "data/eval_labels.csv"

CHOICES = {"s": "scam-like", "f": "fine", "u": "cant-tell"}


def load_labels() -> Dict[str, str]:
    if not os.path.exists(LABELS_PATH):
        return {}
    labels: Dict[str, str] = {}
    with open(LABELS_PATH, "r", newline="") as f:
        for row in csv.DictReader(f):
            if row.get("listing_id") and row.get("label"):
                labels[row["listing_id"]] = row["label"]
    return labels


def save_label(listing_id: str, label: str) -> None:
    file_exists = os.path.exists(LABELS_PATH)
    with open(LABELS_PATH, "a", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=["listing_id", "label"])
        if not file_exists:
            writer.writeheader()
        writer.writerow({"listing_id": listing_id, "label": label})


def print_report() -> None:
    if not os.path.exists(KEY_PATH):
        print(f"Missing {KEY_PATH}.")
        return
    with open(KEY_PATH, "r") as f:
        key = json.load(f)
    labels = load_labels()
    if not labels:
        print("No labels saved yet. Run: .venv/bin/python -m ml.label_eval")
        return

    counts = {"all3": Counter(), "none": Counter()}
    for lid, label in labels.items():
        group = key.get(lid)
        if group in counts:
            counts[group][label] += 1

    print("\n=== SNARE Blind Evaluation Report ===")
    for group_name, title in (("all3", "Flagged by all 3 models"), ("none", "Random unpicked")):
        c = counts[group_name]
        total = sum(c.values())
        scam_like = c["scam-like"]
        pct = (scam_like / total * 100) if total else 0.0
        print(f"\n{title} (n={total}):")
        print(f"  scam-like: {scam_like} ({pct:.1f}%)")
        print(f"  fine:      {c['fine']}")
        print(f"  cant-tell: {c['cant-tell']}")


def label_loop() -> None:
    if not os.path.exists(QUEUE_PATH):
        print(f"Missing {QUEUE_PATH}.")
        return
    with open(QUEUE_PATH, "r") as f:
        queue = json.load(f)
    labels = load_labels()
    remaining = [ad for ad in queue if ad["listing_id"] not in labels]

    print(f"\nLoaded {len(queue)} ads ({len(labels)} already labeled, {len(remaining)} left).")
    print("Keys: [s] scam-like   [f] fine   [u] can't tell   [q] save & quit\n")

    for i, ad in enumerate(remaining, start=1):
        print("=" * 72)
        print(f"Ad {len(labels) + i}/{len(queue)}")
        price = f"${ad['price']:,.0f}" if ad.get("price") is not None else "No price"
        facts = ", ".join(
            str(part)
            for part in (
                f"{ad['bedrooms']} bed" if ad.get("bedrooms") is not None else None,
                f"{ad['bathrooms']} bath" if ad.get("bathrooms") is not None else None,
                f"{ad['square_footage']} sq ft" if ad.get("square_footage") else None,
            )
            if part
        )
        loc = ", ".join(p for p in (ad.get("address"), ad.get("city"), ad.get("state")) if p)
        print(f"Title:   {ad.get('title') or '(no title)'}")
        print(f"Price:   {price}" + (f"  |  {facts}" if facts else ""))
        print(f"Where:   {loc or '(no address/city)'}")
        print("-" * 72)
        print((ad.get("description") or "(no description)").strip())
        print("-" * 72)

        while True:
            ans = input("[s] scam-like / [f] fine / [u] can't tell / [q] quit > ").strip().lower()
            if ans == "q":
                print("\nSaved! Run again anytime to resume, or add --report to see results.")
                return
            if ans in CHOICES:
                save_label(ad["listing_id"], CHOICES[ans])
                break
            print("Type s, f, u, or q.")

    print("\nAll ads labeled! Showing report:")
    print_report()


def main() -> None:
    parser = argparse.ArgumentParser(description="SNARE blind ad labeler")
    parser.add_argument("--report", action="store_true", help="Print blind evaluation report")
    args = parser.parse_args()
    if args.report:
        print_report()
    else:
        label_loop()


if __name__ == "__main__":
    main()
