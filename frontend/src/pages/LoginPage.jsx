import React, { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  X,
} from "lucide-react";
import { loginUser } from "../services/authService";
import { useAuth } from "../context/AuthContext";
import { getApiError } from "../services/api";
import { AuthRobotScene, CareerVerseLogoMark } from "../components/auth/AuthRobotScene";
import "./AuthPages.css";

const REMEMBERED_EMAIL_KEY = "cv_remembered_email";

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login } = useAuth();

  const [form, setForm] = useState(() => {
    let savedEmail = "";
    try {
      savedEmail = localStorage.getItem(REMEMBERED_EMAIL_KEY) || "";
    } catch {}
    return {
      email: location.state?.registeredEmail || savedEmail,
      password: "",
    };
  });
  const [rememberMe, setRememberMe] = useState(() => {
    try {
      return Boolean(localStorage.getItem(REMEMBERED_EMAIL_KEY));
    } catch {
      return false;
    }
  });
  const [showPassword, setShowPassword] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (loading) return;
    setError("");

    if (!form.email.trim()) {
      setError("Please provide your email address.");
      return;
    }
    if (!form.password) {
      setError("Please enter your password.");
      return;
    }

    setLoading(true);
    try {
      const response = await loginUser({ email: form.email.trim(), password: form.password });
      try {
        if (rememberMe) {
          localStorage.setItem(REMEMBERED_EMAIL_KEY, form.email.trim());
        } else {
          localStorage.removeItem(REMEMBERED_EMAIL_KEY);
        }
      } catch {}
      login(response, { email: form.email.trim() });
      navigate("/dashboard");
    } catch (err) {
      setError(getApiError(err, "Authentication failed. Please verify your email and password."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="cv-auth2-root" data-testid="login-page">
      {/* Subtle bottom-left wave accent */}
      <svg className="cv-auth2-wave-bl" viewBox="0 0 420 150" fill="none" aria-hidden="true">
        <path
          d="M0 150 L0 85 Q110 35 220 92 T420 68 L420 150 Z"
          fill="rgba(167, 139, 250, 0.25)"
        />
      </svg>

      <div className="cv-auth2-stage">
        {/* Floating Glassmorphism Sign-in Card */}
        <div className="cv-auth2-card-wrap">
          <main className="cv-auth2-card">
            <Link to="/" className="cv-auth2-brand">
              <CareerVerseLogoMark size={30} />
              <span className="cv-auth2-brand-name">CareerVerse AI</span>
            </Link>

            <h1 className="cv-auth2-title">Welcome back 👋</h1>
            <p className="cv-auth2-subtitle">
              Sign in to continue your career journey.
            </p>

            {location.state?.registeredEmail && !error && (
              <div className="cv-auth2-alert cv-auth2-alert-success" role="status">
                <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>Account created successfully! Please sign in.</span>
              </div>
            )}

            {error && (
              <div className="cv-auth2-alert cv-auth2-alert-error" role="alert" data-testid="login-error">
                <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="cv-auth2-form" noValidate>
              <div className="cv-auth2-field">
                <label className="cv-auth2-label" htmlFor="login-email">
                  Email address
                </label>
                <div className="cv-auth2-input-wrap">
                  <span className="cv-auth2-input-icon">
                    <Mail size={16} />
                  </span>
                  <input
                    id="login-email"
                    name="email"
                    type="email"
                    className="cv-auth2-input"
                    value={form.email}
                    onChange={handleChange}
                    placeholder="Enter your email"
                    autoComplete="email"
                    required
                    disabled={loading}
                  />
                </div>
              </div>

              <div className="cv-auth2-field">
                <label className="cv-auth2-label" htmlFor="login-password">
                  Password
                </label>
                <div className="cv-auth2-input-wrap">
                  <span className="cv-auth2-input-icon">
                    <Lock size={16} />
                  </span>
                  <input
                    id="login-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    className="cv-auth2-input"
                    value={form.password}
                    onChange={handleChange}
                    placeholder="Enter your password"
                    autoComplete="current-password"
                    required
                    disabled={loading}
                  />
                  <button
                    type="button"
                    className="cv-auth2-eye-btn"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    data-testid="toggle-login-password"
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div className="cv-auth2-row-between">
                <label className="cv-auth2-check-label">
                  <input
                    type="checkbox"
                    className="cv-auth2-check-native"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    disabled={loading}
                  />
                  <span className="cv-auth2-check-box" aria-hidden="true">
                    {rememberMe && <Check size={12} strokeWidth={3} />}
                  </span>
                  <span>Remember me</span>
                </label>

                <button
                  type="button"
                  className="cv-auth2-link-btn"
                  onClick={() => setForgotOpen(true)}
                  data-testid="forgot-password-btn"
                >
                  Forgot password?
                </button>
              </div>

              <button
                type="submit"
                className="cv-auth2-submit"
                disabled={loading}
                data-testid="login-submit-btn"
              >
                {loading ? (
                  <span>Signing In…</span>
                ) : (
                  <>
                    <span>Sign In</span>
                    <ArrowRight size={17} />
                  </>
                )}
              </button>
            </form>

            <p className="cv-auth2-footer-link">
              New to CareerVerse AI?
              <Link to="/register" data-testid="goto-register-link">
                Create an account →
              </Link>
            </p>
          </main>
        </div>

        {/* 3D Cyra Robot holding the card */}
        <AuthRobotScene />
      </div>

      {/* Honest Forgot Password Modal (matches supported backend flow) */}
      {forgotOpen && (
        <div
          className="cv-auth2-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="forgot-pw-title"
          data-testid="forgot-password-modal"
        >
          <div className="cv-auth2-modal">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
              <h2 id="forgot-pw-title" style={{ margin: 0, fontSize: "1.1rem", fontWeight: 800 }}>
                Password Recovery
              </h2>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setForgotOpen(false)}
                style={{ background: "transparent", border: "none", cursor: "pointer", color: "#64748b", padding: 4 }}
              >
                <X size={18} />
              </button>
            </div>
            <p style={{ margin: "0 0 14px", fontSize: "0.88rem", color: "#475569", lineHeight: 1.5 }}>
              Self-service email password reset is not enabled on this local CareerVerse AI server.
              Please contact your workspace administrator or create a new account if needed.
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button
                type="button"
                onClick={() => setForgotOpen(false)}
                className="cv-auth2-submit"
                style={{ width: "auto", padding: "0 18px", height: 38, fontSize: "0.85rem" }}
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
