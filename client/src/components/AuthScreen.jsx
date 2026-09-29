import { useState } from "react";
import { fieldMap, forgotPassword, login, register, resetPassword } from "../api.js";

const DEMOS = [
  ["Читатель", "reader@bookshelf.local", "Reader123!"],
  ["Библиотекарь", "librarian@bookshelf.local", "Librarian123!"],
  ["Администратор", "admin@bookshelf.local", "Admin123!"],
];

export default function AuthScreen({ resetToken = "", onAuthenticated, onCancelReset }) {
  const [mode, setMode] = useState(resetToken ? "reset" : "login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [pending, setPending] = useState(false);
  const [info, setInfo] = useState("");
  const [preview, setPreview] = useState(null);

  function resetMessages() {
    setError("");
    setFieldErrors({});
    setInfo("");
    setPreview(null);
  }

  function switchMode(nextMode) {
    resetMessages();
    setPassword("");
    setConfirm("");
    setMode(nextMode);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    resetMessages();

    if ((mode === "register" || mode === "reset") && password !== confirm) {
      setFieldErrors({ confirm: "Пароли не совпадают" });
      return;
    }

    setPending(true);
    try {
      if (mode === "login") {
        onAuthenticated(await login(email, password));
        return;
      }
      if (mode === "register") {
        onAuthenticated(await register(email, password));
        return;
      }
      if (mode === "forgot") {
        const data = await forgotPassword(email);
        setInfo(data.message);
        setPreview(data.preview || null);
        return;
      }
      const data = await resetPassword(resetToken, password);
      setInfo(data.message);
      setPassword("");
      setConfirm("");
      window.history.replaceState({}, "", window.location.pathname);
    } catch (requestError) {
      setError(requestError.message);
      setFieldErrors(fieldMap(requestError.errors));
    } finally {
      setPending(false);
    }
  }

  const title =
    mode === "register"
      ? "Регистрация"
      : mode === "forgot"
        ? "Восстановление доступа"
        : mode === "reset"
          ? "Новый пароль"
          : "Вход";

  return (
    <div className="app auth-shell">
      <section className="auth-card">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            B
          </span>
          <div>
            <p className="eyebrow">Книжная полка</p>
            <h1>{title}</h1>
          </div>
        </div>

        <form className="auth-form" onSubmit={handleSubmit}>
          {mode !== "reset" ? (
            <label>
              Электронная почта
              <input
                type="email"
                autoComplete="username"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
              {fieldErrors.email ? <span className="field-error">{fieldErrors.email}</span> : null}
            </label>
          ) : null}

          {mode !== "forgot" ? (
            <label>
              Пароль
              <input
                type="password"
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
              {fieldErrors.password ? (
                <span className="field-error">{fieldErrors.password}</span>
              ) : null}
            </label>
          ) : null}

          {mode === "register" || mode === "reset" ? (
            <label>
              Повторите пароль
              <input
                type="password"
                autoComplete="new-password"
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
                required
              />
              {fieldErrors.confirm ? <span className="field-error">{fieldErrors.confirm}</span> : null}
            </label>
          ) : null}

          {error ? (
            <p className="banner banner-error compact" role="alert">
              {error}
            </p>
          ) : null}
          {info ? <p className="banner banner-info compact">{info}</p> : null}

          <button className="btn btn-primary" type="submit" disabled={pending}>
            {pending ? "Подождите…" : title}
          </button>
        </form>

        {preview ? (
          <article className="mail-preview">
            <p className="eyebrow">Учебное письмо</p>
            <p>
              <strong>Кому:</strong> {preview.to}
            </p>
            <p>
              <strong>Тема:</strong> {preview.subject}
            </p>
            <pre>{preview.text}</pre>
            {preview.resetUrl ? (
              <a href={preview.resetUrl}>Открыть ссылку из письма</a>
            ) : null}
          </article>
        ) : null}

        <div className="auth-links">
          {mode === "login" ? (
            <>
              <button type="button" onClick={() => switchMode("forgot")}>
                Забыли пароль?
              </button>
              <button type="button" onClick={() => switchMode("register")}>
                Создать учётную запись
              </button>
            </>
          ) : null}
          {mode === "register" || mode === "forgot" ? (
            <button type="button" onClick={() => switchMode("login")}>
              Вернуться ко входу
            </button>
          ) : null}
          {mode === "reset" ? (
            <button type="button" onClick={onCancelReset}>
              Вернуться ко входу
            </button>
          ) : null}
        </div>

        {mode === "login" ? (
          <div className="demo-accounts">
            <p>Учебные учётные записи</p>
            <ul>
              {DEMOS.map(([label, demoEmail, demoPassword]) => (
                <li key={demoEmail}>
                  <button
                    type="button"
                    onClick={() => {
                      setEmail(demoEmail);
                      setPassword(demoPassword);
                      resetMessages();
                    }}
                  >
                    {label}
                  </button>
                  <span>
                    {demoEmail} · {demoPassword}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>
    </div>
  );
}
