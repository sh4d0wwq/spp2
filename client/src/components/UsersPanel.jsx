import { useEffect, useState } from "react";
import { getUsers, unlockUser, updateUserRole } from "../api.js";
import { ROLE_LABEL } from "../roles.js";

const ROLES = ["reader", "librarian", "admin"];

function isLocked(user) {
  return Boolean(user.lockedUntil) && new Date(user.lockedUntil) > new Date();
}

export default function UsersPanel({ currentUserId, onClose }) {
  const [items, setItems] = useState([]);
  const [error, setError] = useState("");
  const [pendingId, setPendingId] = useState(null);

  async function load() {
    setError("");
    try {
      const data = await getUsers();
      setItems(data.items);
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function changeRole(user, role) {
    setPendingId(user.id);
    setError("");
    try {
      const updated = await updateUserRole(user.id, role);
      setItems((current) => current.map((item) => (item.id === updated.id ? updated : item)));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setPendingId(null);
    }
  }

  async function handleUnlock(user) {
    setPendingId(user.id);
    setError("");
    try {
      const updated = await unlockUser(user.id);
      setItems((current) => current.map((item) => (item.id === updated.id ? updated : item)));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setPendingId(null);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div
        className="modal"
        role="dialog"
        aria-labelledby="users-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="modal-head">
          <h2 id="users-title">Пользователи</h2>
          <button className="icon-btn" type="button" onClick={onClose} aria-label="Закрыть">
            ×
          </button>
        </div>
        {error ? (
          <p className="banner banner-error compact" role="alert">
            {error}
          </p>
        ) : null}
        <ul className="user-list">
          {items.map((user) => (
            <li key={user.id}>
              <div>
                <strong>{user.email}</strong>
                <span>
                  {ROLE_LABEL[user.role]}
                  {isLocked(user) ? " · заблокирован" : ""}
                  {user.failedAttempts ? ` · неудачных попыток: ${user.failedAttempts}` : ""}
                </span>
              </div>
              <div className="user-actions">
                <select
                  aria-label={`Роль ${user.email}`}
                  value={user.role}
                  disabled={pendingId === user.id || user.id === currentUserId}
                  onChange={(event) => changeRole(user, event.target.value)}
                >
                  {ROLES.map((role) => (
                    <option key={role} value={role}>
                      {ROLE_LABEL[role]}
                    </option>
                  ))}
                </select>
                {isLocked(user) ? (
                  <button
                    className="btn btn-ghost"
                    type="button"
                    disabled={pendingId === user.id}
                    onClick={() => handleUnlock(user)}
                  >
                    Снять блокировку
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
