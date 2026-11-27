/* ==========================================================================
   Passenger Satisfaction Predictor - frontend logic

   Flow: fill step 1 -> step 2 -> step 3 -> POST /api/predict -> show result
   ========================================================================== */

(function () {
  "use strict";

  // ---------- Elements ----------
  const form = document.getElementById("form");
  const steps = Array.from(document.querySelectorAll(".step"));
  const stops = Array.from(document.querySelectorAll(".stop"));
  const stopsWrap = document.getElementById("stopsWrap");
  const backBtn = document.getElementById("backBtn");
  const nextBtn = document.getElementById("nextBtn");
  const sampleBtn = document.getElementById("sampleBtn");
  const againBtn = document.getElementById("againBtn");
  const actions = document.getElementById("actions");
  const errorBox = document.getElementById("error");
  const resultBox = document.getElementById("result");

  const TOTAL_STEPS = steps.length; // 3 form steps, the 4th stop is the result
  let current = 1;

  // ---------- Which fields belong to which step ----------
  const STEP_FIELDS = {
    1: ["customer_type", "type_of_travel", "customer_class", "age", "flight_distance"],
    2: ["ease_of_online_booking", "online_boarding", "checkin_service", "baggage_handling"],
    3: [
      "inflight_wifi_service", "inflight_entertainment", "seat_comfort",
      "leg_room_service", "onboard_service", "inflight_service", "cleanliness",
    ],
  };

  const FIELD_NAMES = {
    customer_type: "customer type", type_of_travel: "purpose of travel",
    customer_class: "cabin class", age: "age", flight_distance: "flight distance",
    ease_of_online_booking: "online booking", online_boarding: "online boarding",
    checkin_service: "check-in service", baggage_handling: "baggage handling",
    inflight_wifi_service: "in-flight Wi-Fi", inflight_entertainment: "in-flight entertainment",
    seat_comfort: "seat comfort", leg_room_service: "leg room",
    onboard_service: "on-board service", inflight_service: "in-flight service",
    cleanliness: "cleanliness",
  };

  // A realistic example so people can try the tool quickly
  const SAMPLE = {
    customer_type: "loyal customer", type_of_travel: "business travel",
    customer_class: "business", age: 41, flight_distance: 1850,
    ease_of_online_booking: 4, online_boarding: 5, checkin_service: 4, baggage_handling: 4,
    inflight_wifi_service: 3, inflight_entertainment: 5, seat_comfort: 5,
    leg_room_service: 4, onboard_service: 4, inflight_service: 4, cleanliness: 5,
  };

  // ---------- Small helpers ----------
  function showError(message) {
    errorBox.textContent = message;
    errorBox.hidden = false;
  }

  function clearError() {
    errorBox.hidden = true;
    errorBox.textContent = "";
    form.querySelectorAll(".is-missing").forEach((el) => el.classList.remove("is-missing"));
  }

  function fieldValue(name) {
    const checked = form.querySelector(`input[name="${name}"]:checked`);
    if (checked) return checked.value;
    const box = form.querySelector(`input[name="${name}"]`);
    return box && box.type !== "radio" ? box.value.trim() : "";
  }

  // The element to highlight when a field is missing
  function fieldWrapper(name) {
    const input = form.querySelector(`input[name="${name}"]`);
    return input.closest("fieldset") || input.closest(".num");
  }

  // ---------- Validation for one step ----------
  function validateStep(n) {
    clearError();
    const missing = [];

    for (const name of STEP_FIELDS[n]) {
      const value = fieldValue(name);

      if (value === "") {
        missing.push(name);
        continue;
      }

      // Number fields also need a sensible range
      if (name === "age") {
        const age = Number(value);
        if (!(age >= 1 && age <= 100)) {
          fieldWrapper(name).classList.add("is-missing");
          showError("Enter an age between 1 and 100.");
          return false;
        }
      }
      if (name === "flight_distance") {
        const d = Number(value);
        if (!(d >= 1 && d <= 10000)) {
          fieldWrapper(name).classList.add("is-missing");
          showError("Enter a flight distance between 1 and 10,000 miles.");
          return false;
        }
      }
    }

    if (missing.length) {
      missing.forEach((name) => fieldWrapper(name).classList.add("is-missing"));
      const names = missing.map((m) => FIELD_NAMES[m]);
      showError(
        missing.length === 1
          ? `Answer the ${names[0]} question to continue.`
          : `Answer all questions to continue. Missing: ${names.join(", ")}.`
      );
      return false;
    }
    return true;
  }

  // ---------- Moving between steps ----------
  function updateRoute(progress) {
    stopsWrap.style.setProperty("--progress", progress);
    stops.forEach((stop, i) => {
      stop.classList.toggle("is-done", i < progress);
      stop.classList.toggle("is-current", i === progress);
    });
  }

  function goToStep(n, backwards = false) {
    current = n;
    steps.forEach((s) => {
      const active = Number(s.dataset.step) === n;
      s.classList.toggle("is-active", active);
      s.classList.toggle("is-back", active && backwards);
    });

    backBtn.hidden = n === 1;
    sampleBtn.hidden = n !== 1;
    nextBtn.textContent = n === TOTAL_STEPS ? "Predict satisfaction" : "Continue";
    updateRoute(n - 1);
    clearError();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // ---------- Collect the form into one object ----------
  function collectData() {
    const data = {};
    Object.values(STEP_FIELDS).flat().forEach((name) => {
      data[name] = fieldValue(name);
    });
    return data;
  }

  // ---------- Send to Flask ----------
  async function submit() {
    nextBtn.disabled = true;
    const label = nextBtn.textContent;
    nextBtn.textContent = "Predicting...";

    try {
      const response = await fetch("/api/predict", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(collectData()),
      });
      const result = await response.json();

      if (!response.ok) {
        showError(result.error || "Something went wrong. Try again.");
        return;
      }
      showResult(result);
    } catch (err) {
      showError("Could not reach the server. Check that Flask is running and try again.");
    } finally {
      nextBtn.disabled = false;
      nextBtn.textContent = label;
    }
  }

  // ---------- Show the result ----------
  const CLASS_LABEL = { eco: "Eco", "eco plus": "Eco Plus", business: "Business" };

  function fillList(boxId, listId, items, suffix) {
    const box = document.getElementById(boxId);
    const list = document.getElementById(listId);
    list.innerHTML = "";
    items.forEach((item) => {
      const li = document.createElement("li");
      const a = document.createElement("span");
      const b = document.createElement("span");
      a.textContent = item.name;
      b.textContent = `${item.rating} of 5`;
      li.append(a, b);
      list.appendChild(li);
    });
    box.hidden = items.length === 0;
  }

  function showResult(r) {
    const data = collectData();

    form.hidden = true;
    resultBox.hidden = false;

    // Re-trigger the entrance animation each time
    resultBox.style.animation = "none";
    void resultBox.offsetWidth;
    resultBox.style.animation = "";

    const pass = document.getElementById("pass");
    pass.classList.toggle("is-bad", !r.satisfied);

    document.getElementById("verdict").textContent = r.label;
    document.getElementById("confidence").textContent = r.satisfied
      ? `The model is ${r.confidence}% confident this passenger will be satisfied.`
      : `The model is ${r.confidence}% confident this passenger will not be satisfied.`;

    // Ticket stub details
    const summary = document.getElementById("summary");
    summary.innerHTML = "";
    const rows = [
      ["Class", CLASS_LABEL[data.customer_class]],
      ["Travel", data.type_of_travel === "business travel" ? "Business" : "Personal"],
      ["Customer", data.customer_type === "loyal customer" ? "Loyal" : "Occasional"],
      ["Age", data.age],
      ["Distance", `${Number(data.flight_distance).toLocaleString()} miles`],
    ];
    rows.forEach(([k, v]) => {
      const wrap = document.createElement("div");
      const dt = document.createElement("dt");
      const dd = document.createElement("dd");
      dt.textContent = k;
      dd.textContent = v;
      wrap.append(dt, dd);
      summary.appendChild(wrap);
    });

    fillList("improveBox", "improveList", r.improve);
    fillList("strengthBox", "strengthList", r.strengths);

    updateRoute(TOTAL_STEPS); // plane lands on the final stop
    actions.hidden = true;
    animateGauge(r.probability);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // Whole numbers normally, one decimal near the ends so 99.9 never shows as 100
  function formatPercent(v) {
    return v >= 99.5 || v <= 0.5 ? v.toFixed(1) : String(Math.round(v));
  }

  // Ring fills and the number counts up together
  function animateGauge(percent) {
    const fill = document.getElementById("gaugeFill");
    const num = document.getElementById("gaugeNum");
    const CIRC = 326.7;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    fill.style.transition = "none";
    fill.style.strokeDashoffset = CIRC;
    void fill.getBoundingClientRect();

    if (reduce) {
      fill.style.strokeDashoffset = CIRC * (1 - percent / 100);
      num.textContent = formatPercent(percent);
      return;
    }

    fill.style.transition = "";
    fill.style.strokeDashoffset = CIRC * (1 - percent / 100);

    const duration = 1400;
    const start = performance.now();
    function tick(now) {
      const t = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - t, 3);
      num.textContent = t < 1 ? String(Math.round(percent * eased)) : formatPercent(percent);
      if (t < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  // ---------- Reset to start ----------
  function reset() {
    form.reset();
    form.hidden = false;
    resultBox.hidden = true;
    actions.hidden = false;
    goToStep(1, true);
  }

  // ---------- Fill the sample passenger ----------
  function fillSample() {
    clearError();
    Object.entries(SAMPLE).forEach(([name, value]) => {
      const radio = form.querySelector(`input[name="${name}"][value="${value}"]`);
      if (radio) {
        radio.checked = true;
      } else {
        form.querySelector(`input[name="${name}"]`).value = value;
      }
    });
  }

  // ---------- Events ----------
  nextBtn.addEventListener("click", () => {
    if (!validateStep(current)) return;
    if (current < TOTAL_STEPS) {
      goToStep(current + 1);
    } else {
      submit();
    }
  });

  backBtn.addEventListener("click", () => {
    if (current > 1) goToStep(current - 1, true);
  });

  sampleBtn.addEventListener("click", fillSample);
  againBtn.addEventListener("click", reset);

  // Enter key moves forward instead of reloading the page
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    nextBtn.click();
  });

  // Clear a field's red highlight as soon as the user answers it
  form.addEventListener("change", (e) => {
    const wrapper = e.target.closest(".is-missing");
    if (wrapper) wrapper.classList.remove("is-missing");
  });
  form.addEventListener("input", (e) => {
    const wrapper = e.target.closest(".is-missing");
    if (wrapper) wrapper.classList.remove("is-missing");
  });

  goToStep(1);
})();
