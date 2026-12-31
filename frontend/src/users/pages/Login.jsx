import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import * as yup from "yup";
import { useDispatch, useSelector } from "react-redux";
import { toast } from "react-toastify";
import { Eye, EyeOff, Loader2, Lock, Mail } from "lucide-react";
import "../styles/login.css";
import loginIllustration from "../../assets/login-illustration.webp";
import api from "../../utils/api";
import { getAuthenticatedRedirectPath, getRedirectPathForRole } from "../../utils/auth";
import { setCredentials } from "../../redux/authSlice";
import { updateSiteSettings } from "../../redux/siteSettingsSlice";

const loginSchema = yup
  .object({
    email: yup
      .string()
      .trim()
      .email("Invalid Email Format")
      .required("Email is required"),
    password: yup
      .string()
      .min(6, "Password must be at least 6 characters")
      .required("Password is required"),
  })
  .required();

export default function LoginPage() {
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const siteName = useSelector((state) => state.siteSettings.siteName);
  const logoUrl = useSelector((state) => state.siteSettings.logoUrl);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isValid, isSubmitting },
  } = useForm({
    resolver: yupResolver(loginSchema),
    mode: "onChange",
  });

  useEffect(() => {
    const savedEmail = localStorage.getItem("rememberedEmail");
    const savedPassword = localStorage.getItem("rememberedPassword");

    if (savedEmail) {
      setValue("email", savedEmail, {
        shouldValidate: true,
        shouldTouch: true,
        shouldDirty: true,
      });
      setRememberMe(true);
    }

    if (savedPassword) {
      setValue("password", savedPassword, {
        shouldValidate: true,
        shouldTouch: true,
        shouldDirty: true,
      });
    }
  }, [setValue]);

  useEffect(() => {
    const redirectPath = getAuthenticatedRedirectPath();
    if (redirectPath) {
      navigate(redirectPath, { replace: true });
    }
  }, [navigate]);

  const onSubmit = async (data) => {
    try {
      if (rememberMe) {
        localStorage.setItem("rememberedEmail", data.email);
        localStorage.setItem("rememberedPassword", data.password);
      } else {
        localStorage.removeItem("rememberedEmail");
        localStorage.removeItem("rememberedPassword");
      }

      const res = await api.post("/api/auth/signin", { ...data, logoUrl });
      dispatch(setCredentials({ user: res.data.user, token: res.data.token }));

      if (res.data.siteSettings) {
        const assignedHotelName =
          typeof res.data.user?.assignedGuestHouseId === "object"
            ? res.data.user.assignedGuestHouseId?.guestHouseName
            : null;

        dispatch(
          updateSiteSettings({
            ...res.data.siteSettings,
            siteName: assignedHotelName || res.data.siteSettings.siteName,
          })
        );
      }

      toast.success("Login Successful!", { autoClose: 1000 });
      navigate(getRedirectPathForRole(res.data.user.role), { replace: true });
    } catch (error) {
      toast.error(error.response?.data?.message || "Login failed", {
        autoClose: 2500,
      });
    }
  };

  return (
    <main className="login-container">
        <section
          className="login-card-landscape"
          aria-labelledby="login-page-title"
        >
          <div className="login-form-panel">
            <header className="login-header login-header--left">
              <h1 id="login-page-title" className="login-title">
                {siteName}
              </h1>
              
            </header>

            <form
              className="login-form"
              onSubmit={handleSubmit(onSubmit)}
              noValidate
            >
              <div className="form-group">
                <label htmlFor="login-email" className="form-label">
                  Email Address
                </label>
                <div className="input-with-icon">
                  <Mail className="input-icon" size={18} aria-hidden="true" />
                  <input
                    id="login-email"
                    type="email"
                    placeholder="you@example.com"
                    autoComplete="username"
                    aria-invalid={Boolean(errors.email)}
                    aria-describedby={errors.email ? "login-email-error" : undefined}
                    className={`form-input form-input--with-icon ${
                      errors.email ? "input-error" : ""
                    }`}
                    {...register("email")}
                  />
                </div>
                {errors.email && (
                  <p id="login-email-error" className="error-text" role="alert">
                    {errors.email.message}
                  </p>
                )}
              </div>

              <div className="form-group">
                <label htmlFor="login-password" className="form-label">
                  Password
                </label>
                <div className="password-wrapper input-with-icon">
                  <Lock className="input-icon" size={18} aria-hidden="true" />
                  <input
                    id="login-password"
                    type={showPassword ? "text" : "password"}
                    placeholder="Enter your password"
                    autoComplete="current-password"
                    aria-invalid={Boolean(errors.password)}
                    aria-describedby={
                      errors.password ? "login-password-error" : undefined
                    }
                    className={`form-input form-input--with-icon ${
                      errors.password ? "input-error" : ""
                    }`}
                    {...register("password")}
                  />
                  <button
                    type="button"
                    className="password-toggle"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                  >
                    {showPassword ? (
                      <EyeOff size={18} aria-hidden="true" />
                    ) : (
                      <Eye size={18} aria-hidden="true" />
                    )}
                  </button>
                </div>
                {errors.password && (
                  <p
                    id="login-password-error"
                    className="error-text"
                    role="alert"
                  >
                    {errors.password.message}
                  </p>
                )}
              </div>

              <div className="form-options">
                <div className="checkbox-group">
                  <input
                    id="rememberMe"
                    type="checkbox"
                    className="checkbox-input"
                    checked={rememberMe}
                    onChange={() => setRememberMe((prev) => !prev)}
                  />
                  <label htmlFor="rememberMe" className="checkbox-label">
                    Remember me
                  </label>
                </div>
              </div>

              <button
                type="submit"
                className="login-button"
                disabled={!isValid || isSubmitting}
                aria-busy={isSubmitting}
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="login-button-spinner" size={18} aria-hidden="true" />
                    <span>Signing In...</span>
                  </>
                ) : (
                  "Sign In"
                )}
              </button>
            </form>

            <footer className="login-footer login-footer--left">
              <p className="footer-text">Need access? Contact a super admin.</p>
            </footer>
          </div>

          <div className="login-visual-panel">
            <div className="login-illustration-frame">
              <img
                src={loginIllustration}
                alt="Hotel booking and property management overview illustration"
                width={500}
                height={500}
                decoding="async"
                className="login-illustration-image"
                draggable={false}
              />
            </div>
            
          </div>
        </section>
      </main>
  );
}
