import React, { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  Lock,
  Mail,
  User,
} from "lucide-react";
import { registerUser } from "../services/authService";
import { getApiError } from "../services/api";
import { AuthRobotScene, CareerVerseLogoMark } from "../components/auth/AuthRobotScene";
import "./AuthPages.css";

export default function RegisterPage() {
  const navigate = useNavigate();

  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
  });
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  };

  const passwordChecks = useMemo(() => {
    const p = form.password || "";
    return [
      { id: "len", label: "At least 8 characters", met: p.length >= 8 },
      { id: "upper", label: "One uppercase letter (A–Z)", met: /[A-Z]/.test(p) },
      { id: "lower", label: "One lowercase letter (a–z)", met: /[a-z]/.test(p) },
      { id: "num", label: "One number (0–9)", met: /[0-9]/.test(p) },
      { id: "special", label: "One special character (!@#$%^&*)", met: /[^A-Za-z0-9]/.test(p) },
    ];
  }, [form.password]);

  const allReqsMet = passwordChecks.every((c) => c.met);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (loading) return;
    setError("");

    if (!form.name.trim()) {
      setError("Please enter your full name.");
      return;
    }
    if (!form.email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      setError("Please provide a valid email address.");
      return;
    }
    if (!allReqsMet) {
      setError("Please ensure your password meets all requirements below.");
      return;
    }
    if (form.password !== form.confirmPassword) {
      setError("Passwords do not match. Please re-enter your password.");
      return;
    }

    setLoading(true);
    try {
      await registerUser({
        name: form.name.trim(),
        email: form.email.trim(),
        password: form.password,
      });
      navigate("/login", { state: { registeredEmail: form.email.trim() } });
    } catch (err) {
      setError(getApiError(err, "Registration could not be completed."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="cv-auth2-root" data-testid="register-page">
      <svg className="cv-auth2-wave-bl" viewBox="0 0 420 150" fill="none" aria-hidden="true">
        <path
          d="M0 150 L0 85 Q110 35 220 92 T420 68 L420 150 Z"
          fill="rgba(167, 139, 250, 0.25)"
        />
      </svg>

      <div className="cv-auth2-stage">
        {/* Floating Glassmorphism Registration Card */}
        <div className="cv-auth2-card-wrap">
          <main className="cv-auth2-card">
            <Link to="/" className="cv-auth2-brand">
              <CareerVerseLogoMark size={30} />
              <span className="cv-auth2-brand-name">CareerVerse AI</span>
            </Link>

            <h1 className="cv-auth2-title">Create Your Account</h1>
            <p className="cv-auth2-subtitle">
              Start your AI-powered career journey today.
            </p>

            {error && (
              <div className="cv-auth2-alert cv-auth2-alert-error" role="alert" data-testid="register-error">
                <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="cv-auth2-form" noValidate>
              <div className="cv-auth2-field">
                <label className="cv-auth2-label" htmlFor="reg-name">
                  Full Name
                </label>
                <div className="cv-auth2-input-wrap">
                  <span className="cv-auth2-input-icon">
                    <User size={16} />
                  </span>
                  <input
                    id="reg-name"
                    name="name"
                    type="text"
                    className="cv-auth2-input"
                    value={form.name}
                    onChange={handleChange}
                    placeholder="Enter your full name"
                    autoComplete="name"
                    required
                    disabled={loading}
                  />
                </div>
              </div>

              <div className="cv-auth2-field">
                <label className="cv-auth2-label" htmlFor="reg-email">
                  Email Address
                </label>
                <div className="cv-auth2-input-wrap">
                  <span className="cv-auth2-input-icon">
                    <Mail size={16} />
                  </span>
                  <input
                    id="reg-email"
                    name="email"
                    type="email"
                    className="cv-auth2-input"
                    value={form.email}
                    onChange={handleChange}
                    placeholder="Enter your email address"
                    autoComplete="email"
                    required
                    disabled={loading}
                  />
                </div>
              </div>

              <div className="cv-auth2-field">
                <label className="cv-auth2-label" htmlFor="reg-password">
                  Password
                </label>
                <div className="cv-auth2-input-wrap">
                  <span className="cv-auth2-input-icon">
                    <Lock size={16} />
                  </span>
                  <input
                    id="reg-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    className="cv-auth2-input"
                    value={form.password}
                    onChange={handleChange}
                    placeholder="Create a password"
                    autoComplete="new-password"
                    required
                    disabled={loading}
                  />
                  <button
                    type="button"
                    className="cv-auth2-eye-btn"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    data-testid="toggle-reg-password"
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div className="cv-auth2-field">
                <label className="cv-auth2-label" htmlFor="reg-confirm-password">
                  Confirm Password
                </label>
                <div className="cv-auth2-input-wrap">
                  <span className="cv-auth2-input-icon">
                    <Lock size={16} />
                  </span>
                  <input
                    id="reg-confirm-password"
                    name="confirmPassword"
                    type={showConfirmPassword ? "text" : "password"}
                    className="cv-auth2-input"
                    value={form.confirmPassword}
                    onChange={handleChange}
                    placeholder="Re-enter your password"
                    autoComplete="new-password"
                    required
                    disabled={loading}
                  />
                  <button
                    type="button"
                    className="cv-auth2-eye-btn"
                    onClick={() => setShowConfirmPassword((v) => !v)}
                    aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                    data-testid="toggle-reg-confirm-password"
                  >
                    {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div className="cv-auth2-reqs" data-testid="password-requirements">
                <div className="cv-auth2-reqs-title">Password must contain:</div>
                {passwordChecks.map((req) => (
                  <div
                    key={req.id}
                    className={`cv-auth2-req-item ${req.met ? "met" : ""}`}
                    data-met={req.met ? "true" : "false"}
                  >
                    <Check size={14} strokeWidth={req.met ? 3 : 2} />
                    <span>{req.label}</span>
                  </div>
                ))}
              </div>

              <button
                type="submit"
                className="cv-auth2-submit"
                disabled={loading}
                data-testid="register-submit-btn"
              >
                {loading ? (
                  <span>Creating Account…</span>
                ) : (
                  <>
                    <span>Create Account</span>
                    <ArrowRight size={17} />
                  </>
                )}
              </button>
            </form>

            <p className="cv-auth2-footer-link">
              Already have an account?
              <Link to="/login" data-testid="goto-login-link">
                Sign In
              </Link>
            </p>
          </main>
        </div>

        {/* 3D Cyra Robot holding the card */}
        <AuthRobotScene />
      </div>
    </div>
  );
}
