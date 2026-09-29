import { useEffect, useState } from "react";
import { clearToken, getSessions, revokeSession } from "../api.js";

function formatDate(value) {
  if (!value) return "—";
  return new Date(value).toLocaleString("ru-RU", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function SessionsPanel({ isAdmin, onClose, onCurrentRevoked }) {
  const [items, setItems] = useState([]);
  const [limit, setLimit] = useState(3);
  const [showAll, setShowAll] = useState(false);
  const [error, setError] = useState("");
  const [pendingId, setPendingId] = useState(null);

  async function load(all = showAll) {
    setError("");
    try {
      const data = await getSessions(all);
      setItems(data.items);
      setLimit(data.limit);
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  useEffect(() => {
    load(false);
  }, []);

  async function handleRevoke(item) {
    setPendingId(item.id);
    setError("");
    try {
      await revokeSession(item.id);
      if (item.current) {
        clearToken();
        onCurrentRevoked();
        return;
      }
      await load(showAll);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setPendingId(null);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div
        className="modal compact-modal"
        role="dialog"
        aria-labelledby="sessions-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="modal-head">
          <h2 id="sessions-title">Активные подключения</h2>
          <button className="icon-btn" type="button" onClick={onClose} aria-label="Закрыть">
            ×
          </button>
        </div>
        <p className="hint">
          Одновременно можно держать не больше {limit} сессий. Самая старая закрывается при новом входе.
        </p>
        {isAdmin ? (
          <label className="check-row">
            <input
              type="checkbox"
              checked={showAll}
              onChange={(event) => {
                const next = event.target.checked;
                setShowAll(next);
                load(next);
              }}
            />
            Показать все подключения
          </label>
        ) : null}
        {error ? (
          <p className="banner banner-error compact" role="alert">
            {error}
          </p>
        ) : null}
        <ul className="session-list">
          {items.length ? (
            items.map((item) => (
              <li key={item.id}>
                <div>
                  <strong>{item.current ? "Это устройство" : item.email}</strong>
                  <span>
                    {item.ip || "неизвестный адрес"} · с {formatDate(item.createdAt)}
                  </span>
                  <span>активность {formatDate(item.lastSeenAt)}</span>
                </div>
                <button
                  className="btn btn-ghost"
                  type="button"
                  disabled={pendingId === item.id}
                  onClick={() => handleRevoke(item)}
                >
                  Завершить
                </button>
              </li>
            ))
          ) : (
            <li className="hint">Активных сессий нет.</li>
          )}
        </ul>
      </div>
    </div>
  );
}
