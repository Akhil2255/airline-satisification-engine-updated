# Passenger Satisfaction Predictor

Flask web app that predicts whether an airline passenger will be satisfied,
using the trained XGBoost model in `model/airline_satisfaction_model.pkl`.

## Run it
```bash
python -m venv venv
venv\Scripts\activate          # Windows   (Mac/Linux: source venv/bin/activate)
pip install -r requirements.txt
python app.py
```
Open http://127.0.0.1:5000

If loading the model fails, install the same scikit-learn and xgboost
versions that Colab used (check with `import sklearn, xgboost`).

## Project layout
```
app.py                  Flask server: validation, preprocessing, prediction
model/                  saved model bundle (.pkl)
templates/index.html    page structure
static/css/style.css    design and animations
static/js/app.js        form steps, validation, API call, result display
requirements.txt        Python packages
```

## Logic flow
1. The form collects the 16 inputs the model uses, over 3 steps.
2. `app.js` checks each step before moving on, then POSTs JSON to `/api/predict`.
3. `app.py` validates every value, caps outliers with the training limits,
   orders the columns as in training, scales them, and runs XGBoost.
4. The JSON response (label, probability, tips) is shown as a boarding pass.
