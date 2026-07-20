/**
 * components/TripForm.jsx
 * Four-field form: current location, pickup, dropoff, current cycle used.
 * Inline validation + loading state.
 */
import { useState } from "react";
import { MapPin, Navigation, Package, Clock, ArrowRight, Loader } from "lucide-react";

const FIELDS = [
  {
    key: "current_location",
    label: "Current Location",
    placeholder: "e.g. Dallas, TX",
    icon: Navigation,
    type: "text",
  },
  {
    key: "pickup_location",
    label: "Pickup Location",
    placeholder: "e.g. Fort Worth, TX",
    icon: Package,
    type: "text",
  },
  {
    key: "dropoff_location",
    label: "Dropoff Location",
    placeholder: "e.g. Oklahoma City, OK",
    icon: MapPin,
    type: "text",
  },
  {
    key: "current_cycle_used",
    label: "Current Cycle Used (hrs)",
    placeholder: "0–70",
    icon: Clock,
    type: "number",
  },
];

function validate(values) {
  const errors = {};
  FIELDS.forEach(({ key, label }) => {
    if (!String(values[key]).trim()) {
      errors[key] = `${label} is required`;
    }
  });
  const cycleVal = parseFloat(values.current_cycle_used);
  if (!isNaN(cycleVal) && (cycleVal < 0 || cycleVal > 70)) {
    errors.current_cycle_used = "Must be between 0 and 70";
  }
  return errors;
}

export default function TripForm({ onSubmit, loading }) {
  const [values, setValues] = useState({
    current_location: "",
    pickup_location: "",
    dropoff_location: "",
    current_cycle_used: "",
  });
  const [touched, setTouched] = useState({});
  const [errors, setErrors] = useState({});

  function handleChange(key, val) {
    setValues((v) => ({ ...v, [key]: val }));
    if (touched[key]) {
      const errs = validate({ ...values, [key]: val });
      setErrors(errs);
    }
  }

  function handleBlur(key) {
    setTouched((t) => ({ ...t, [key]: true }));
    const errs = validate(values);
    setErrors(errs);
  }

  function handleSubmit(e) {
    e.preventDefault();
    const allTouched = Object.fromEntries(FIELDS.map((f) => [f.key, true]));
    setTouched(allTouched);
    const errs = validate(values);
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;
    onSubmit({
      ...values,
      current_cycle_used: parseFloat(values.current_cycle_used),
    });
  }

  return (
    <form className="form-section" onSubmit={handleSubmit} style={{ borderBottom: "none" }}>
      <div className="form-section__title">Trip Parameters</div>

      {FIELDS.map(({ key, label, placeholder, icon: Icon, type }) => (
        <div className="field" key={key}>
          <label className="field__label" htmlFor={`field-${key}`}>
            <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <Icon size={11} style={{ opacity: 0.6 }} />
              {label}
            </span>
          </label>
          <input
            id={`field-${key}`}
            className="field__input"
            type={type}
            value={values[key]}
            placeholder={placeholder}
            step={type === "number" ? "0.5" : undefined}
            min={type === "number" ? "0" : undefined}
            max={type === "number" ? "70" : undefined}
            onChange={(e) => handleChange(key, e.target.value)}
            onBlur={() => handleBlur(key)}
            disabled={loading}
            autoComplete="off"
          />
          {touched[key] && errors[key] && (
            <div className="field__error">{errors[key]}</div>
          )}
        </div>
      ))}

      <div style={{ marginTop: "var(--s4)" }}>
        <button
          id="plan-trip-btn"
          type="submit"
          className="btn btn--primary"
          disabled={loading}
        >
          {loading ? (
            <>
              <Loader size={14} className="spin" />
              Planning route…
            </>
          ) : (
            <>
              Plan Trip
              <ArrowRight size={14} />
            </>
          )}
        </button>
      </div>

      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
        .spin { animation: spin 0.8s linear infinite; }
      `}</style>
    </form>
  );
}
