"""
Passenger Satisfaction Predictor - Flask backend.

Flow:  browser form -> POST /api/predict (JSON) -> validate ->
       preprocess exactly like training -> XGBoost -> JSON result -> browser
"""
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from flask import Flask, jsonify, render_template, request

BASE_DIR = Path(__file__).resolve().parent
MODEL_PATH = BASE_DIR / "model" / "airline_satisfaction_model.pkl"

app = Flask(__name__)

# ---------------------------------------------------------------------------
# Load the saved bundle once, when the server starts (not on every request)
# ---------------------------------------------------------------------------
bundle = joblib.load(MODEL_PATH)
model = bundle["model"]
scaler = bundle["scaler"]
FEATURES = bundle["selected_features"]  # exact column order the model expects
MAPS = bundle["maps"]                   # text -> number conversions
CAPS = bundle["caps"]                   # outlier limits learned in training

# Feature importance from the model, used to rank the "what to improve" tips
IMPORTANCE = dict(zip(FEATURES, model.feature_importances_))

# Fields the form must send
CATEGORICAL = ["customer_type", "type_of_travel", "customer_class"]
RATINGS = [
    "ease_of_online_booking", "online_boarding", "checkin_service",
    "baggage_handling", "inflight_wifi_service", "inflight_entertainment",
    "seat_comfort", "leg_room_service", "onboard_service",
    "inflight_service", "cleanliness",
]

# Friendly names shown to the user
LABELS = {
    "ease_of_online_booking": "Online booking",
    "online_boarding": "Online boarding",
    "checkin_service": "Check-in service",
    "baggage_handling": "Baggage handling",
    "inflight_wifi_service": "In-flight Wi-Fi",
    "inflight_entertainment": "In-flight entertainment",
    "seat_comfort": "Seat comfort",
    "leg_room_service": "Leg room",
    "onboard_service": "On-board service",
    "inflight_service": "In-flight service",
    "cleanliness": "Cleanliness",
}


class ValidationError(Exception):
    """Raised when the submitted data is missing or out of range."""


def validate(data: dict) -> dict:
    """Check every field and return clean values. Raises ValidationError on problems."""
    clean = {}

    # Text choices must be one of the values the model was trained on
    for col in CATEGORICAL:
        value = str(data.get(col, "")).strip().lower()
        if value not in MAPS[col]:
            raise ValidationError(f"Please choose a valid option for {col.replace('_', ' ')}.")
        clean[col] = MAPS[col][value]

    # Age: realistic range
    try:
        age = float(data.get("age"))
    except (TypeError, ValueError):
        raise ValidationError("Age must be a number.")
    if not 1 <= age <= 100:
        raise ValidationError("Age must be between 1 and 100.")
    clean["age"] = age

    # Flight distance in miles (the dataset's unit)
    try:
        dist = float(data.get("flight_distance"))
    except (TypeError, ValueError):
        raise ValidationError("Flight distance must be a number.")
    if not 1 <= dist <= 10000:
        raise ValidationError("Flight distance must be between 1 and 10,000 miles.")
    clean["flight_distance"] = dist

    # Service ratings: 0 (not applicable) to 5
    for col in RATINGS:
        try:
            rating = int(data.get(col))
        except (TypeError, ValueError):
            raise ValidationError(f"Please rate {LABELS[col].lower()}.")
        if not 0 <= rating <= 5:
            raise ValidationError(f"{LABELS[col]} must be rated between 0 and 5.")
        clean[col] = rating

    return clean


def preprocess(clean: dict) -> np.ndarray:
    """Repeat the training steps: cap outliers -> pick features in order -> scale."""
    row = dict(clean)
    for col, (low, high) in CAPS.items():
        if col in row:
            row[col] = float(np.clip(row[col], low, high))
    frame = pd.DataFrame([row])[FEATURES]
    return scaler.transform(frame)


def improvement_tips(clean: dict, limit: int = 3) -> list:
    """Low-rated services (1-2), ranked by how much the model cares about them."""
    weak = [c for c in RATINGS if 1 <= clean[c] <= 2]
    weak.sort(key=lambda c: IMPORTANCE.get(c, 0), reverse=True)
    return [{"name": LABELS[c], "rating": clean[c]} for c in weak[:limit]]


def strengths(clean: dict, limit: int = 3) -> list:
    """High-rated services (4-5), ranked by importance."""
    strong = [c for c in RATINGS if clean[c] >= 4]
    strong.sort(key=lambda c: IMPORTANCE.get(c, 0), reverse=True)
    return [{"name": LABELS[c], "rating": clean[c]} for c in strong[:limit]]


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------
# Rating questions grouped by form step (key, label shown on the page)
BOOKING_QUESTIONS = [
    ("ease_of_online_booking", "Ease of online booking"),
    ("online_boarding", "Online boarding"),
    ("checkin_service", "Check-in service"),
    ("baggage_handling", "Baggage handling"),
]
ONBOARD_QUESTIONS = [
    ("inflight_wifi_service", "In-flight Wi-Fi"),
    ("inflight_entertainment", "In-flight entertainment"),
    ("seat_comfort", "Seat comfort"),
    ("leg_room_service", "Leg room"),
    ("onboard_service", "On-board service"),
    ("inflight_service", "In-flight service"),
    ("cleanliness", "Cleanliness"),
]


@app.route("/")
def index():
    return render_template(
        "index.html",
        booking_questions=BOOKING_QUESTIONS,
        onboard_questions=ONBOARD_QUESTIONS,
    )


@app.route("/api/predict", methods=["POST"])
def predict():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify(error="Send the form data as JSON."), 400

    try:
        clean = validate(data)
    except ValidationError as err:
        return jsonify(error=str(err)), 422

    try:
        X = preprocess(clean)
        proba = float(model.predict_proba(X)[0][1])  # chance of "satisfied"
    except Exception:
        app.logger.exception("Prediction failed")
        return jsonify(error="The model could not make a prediction. Try again."), 500

    satisfied = proba >= 0.5
    # XGBoost can output exactly 0 or 1; never show absolute certainty
    proba = min(max(proba, 0.001), 0.999)
    return jsonify(
        satisfied=satisfied,
        label="Satisfied" if satisfied else "Neutral or dissatisfied",
        probability=round(proba * 100, 1),
        confidence=round(max(proba, 1 - proba) * 100, 1),
        improve=improvement_tips(clean),
        strengths=strengths(clean),
    )


@app.route("/health")
def health():
    return jsonify(status="ok", features=len(FEATURES))


if __name__ == "__main__":
    app.run(debug=True)
