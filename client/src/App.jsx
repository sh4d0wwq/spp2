import { useCallback, useEffect, useMemo, useState } from "react";
import {
  clearToken,
  createBook,
  deleteBook,
  fieldMap,
  getBooks,
  getGenres,
  getMe,
  getToken,
  logout,
  updateBook,
} from "./api.js";
import AuthScreen from "./components/AuthScreen.jsx";
import BookDetails from "./components/BookDetails.jsx";
import BookForm from "./components/BookForm.jsx";
import BookGrid from "./components/BookGrid.jsx";
import ConfirmDialog from "./components/ConfirmDialog.jsx";
import SessionsPanel from "./components/SessionsPanel.jsx";
import Toast from "./components/Toast.jsx";
import UsersPanel from "./components/UsersPanel.jsx";
import { ROLE_LABEL, canDeleteBooks, canManageUsers, canWriteBooks } from "./roles.js";

const EMPTY_FILTERS = { search: "", genre: "", sort: "createdAt" };

export default function App() {
  const [resetToken, setResetToken] = useState(
    () => new URLSearchParams(window.location.search).get("reset") || "",
  );
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(true);
  const [books, setBooks] = useState([]);
  const [genres, setGenres] = useState([]);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [searchInput, setSearchInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState("");
  const [selected, setSelected] = useState(null);
  const [formMode, setFormMode] = useState(null);
  const [formError, setFormError] = useState("");
  const [formFieldErrors, setFormFieldErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [toast, setToast] = useState(null);
  const [sessionsOpen, setSessionsOpen] = useState(false);
  const [usersOpen, setUsersOpen] = useState(false);

  const showToast = useCallback((type, text) => {
    setToast({ type, text, id: Date.now() });
  }, []);

  const loadBooks = useCallback(async () => {
    setLoading(true);
    setListError("");
    try {
      const data = await getBooks(filters);
      setBooks(data.items);
      setSelected((current) => {
        if (!current) return null;
        return data.items.find((book) => book.id === current.id) || null;
      });
    } catch (error) {
      setListError(error.message);
      setBooks([]);
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams(window.location.search);
    if (params.get("reset") || !getToken()) {
      setBooting(false);
      return undefined;
    }
    getMe()
      .then((nextUser) => {
        if (!cancelled) setUser(nextUser);
      })
      .catch(() => {
        clearToken();
        if (!cancelled) setUser(null);
      })
      .finally(() => {
        if (!cancelled) setBooting(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    function handleForcedLogout() {
      setUser(null);
      setBooks([]);
      setSelected(null);
      setSessionsOpen(false);
      setUsersOpen(false);
      showToast("error", "Сессия завершена. Войдите снова.");
    }
    window.addEventListener("auth:logout", handleForcedLogout);
    return () => window.removeEventListener("auth:logout", handleForcedLogout);
  }, [showToast]);

  useEffect(() => {
    if (!user) return;
    getGenres()
      .then((data) => setGenres(data.items))
      .catch(() => setGenres([]));
  }, [user]);

  useEffect(() => {
    if (!user) return;
    loadBooks();
  }, [user, loadBooks]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters((current) =>
        current.search === searchInput ? current : { ...current, search: searchInput },
      );
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(timer);
  }, [toast]);

  const canWrite = canWriteBooks(user?.role);
  const canDelete = canDeleteBooks(user?.role);
  const canManage = canManageUsers(user?.role);

  const stats = useMemo(() => {
    const uniqueAuthors = new Set(books.map((book) => book.author)).size;
    const withCover = books.filter((book) => book.coverUrl).length;
    return { total: books.length, uniqueAuthors, withCover };
  }, [books]);

  function clearResetQuery() {
    setResetToken("");
    window.history.replaceState({}, "", window.location.pathname);
  }

  async function resumeSession() {
    if (!getToken()) return;
    setBooting(true);
    try {
      setUser(await getMe());
    } catch {
      clearToken();
      setUser(null);
    } finally {
      setBooting(false);
    }
  }

  function openCreate() {
    setFormError("");
    setFormFieldErrors({});
    setFormMode({ type: "create", book: null });
  }

  function openEdit(book) {
    setFormError("");
    setFormFieldErrors({});
    setFormMode({ type: "edit", book });
  }

  async function handleSave(formData, { type, book }) {
    setSaving(true);
    setFormError("");
    setFormFieldErrors({});
    try {
      const saved =
        type === "create" ? await createBook(formData) : await updateBook(book.id, formData);
      setFormMode(null);
      showToast("success", type === "create" ? "Книга добавлена" : "Книга обновлена");
      await loadBooks();
      setSelected(saved);
    } catch (error) {
      setFormError(error.message);
      setFormFieldErrors(fieldMap(error.errors));
      if (error.status === 404) showToast("error", error.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!pendingDelete) return;
    try {
      await deleteBook(pendingDelete.id);
      showToast("success", "Книга удалена");
      setPendingDelete(null);
      setSelected(null);
      await loadBooks();
    } catch (error) {
      setPendingDelete(null);
      showToast("error", error.message);
      if (error.status === 404) await loadBooks();
    }
  }

  async function handleLogout() {
    await logout();
    setUser(null);
    setBooks([]);
    setSelected(null);
    setSessionsOpen(false);
    setUsersOpen(false);
    showToast("success", "Сессия завершена");
  }

  if (booting) {
    return (
      <div className="app">
        <p className="boot">Проверяем сессию…</p>
      </div>
    );
  }

  if (resetToken) {
    return (
      <AuthScreen
        resetToken={resetToken}
        onAuthenticated={setUser}
        onCancelReset={() => {
          clearResetQuery();
          resumeSession();
        }}
      />
    );
  }

  if (!user) {
    return <AuthScreen onAuthenticated={setUser} />;
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            B
          </span>
          <div>
            <h1>Книжная полка</h1>
          </div>
        </div>
        <div className="top-actions">
          <span className="role-badge">{ROLE_LABEL[user.role] || user.role}</span>
          <span className="user-mail">{user.email}</span>
          <button className="btn btn-ghost" type="button" onClick={() => setSessionsOpen(true)}>
            Сессии
          </button>
          {canManage ? (
            <button className="btn btn-ghost" type="button" onClick={() => setUsersOpen(true)}>
              Пользователи
            </button>
          ) : null}
          {canWrite ? (
            <button className="btn btn-primary" type="button" onClick={openCreate}>
              Добавить книгу
            </button>
          ) : null}
          <button className="btn btn-ghost" type="button" onClick={handleLogout}>
            Выйти
          </button>
        </div>
      </header>

      <section className="toolbar">
        <label className="search">
          <span className="sr-only">Поиск</span>
          <input
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Поиск по названию или автору"
          />
        </label>
        <label>
          <span className="sr-only">Жанр</span>
          <select
            value={filters.genre}
            onChange={(event) =>
              setFilters((current) => ({ ...current, genre: event.target.value }))
            }
          >
            <option value="">Все жанры</option>
            {genres.map((genre) => (
              <option key={genre} value={genre}>
                {genre}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="sr-only">Сортировка</span>
          <select
            value={filters.sort}
            onChange={(event) =>
              setFilters((current) => ({ ...current, sort: event.target.value }))
            }
          >
            <option value="createdAt">Сначала новые</option>
            <option value="title">По названию</option>
            <option value="author">По автору</option>
            <option value="year">По году</option>
          </select>
        </label>
      </section>

      <section className="stats">
        <article>
          <strong>{stats.total}</strong>
          <span>книг на полке</span>
        </article>
        <article>
          <strong>{stats.uniqueAuthors}</strong>
          <span>авторов</span>
        </article>
        <article>
          <strong>{stats.withCover}</strong>
          <span>с обложкой</span>
        </article>
      </section>

      {listError ? (
        <div className="banner banner-error" role="alert">
          <div>
            <strong>Не удалось загрузить каталог</strong>
            <p>{listError}</p>
          </div>
          <button className="btn btn-ghost" type="button" onClick={loadBooks}>
            Повторить
          </button>
        </div>
      ) : null}

      <BookGrid
        books={books}
        loading={loading}
        selectedId={selected?.id}
        canWrite={canWrite}
        canDelete={canDelete}
        emptyText={
          canWrite
            ? "Добавьте первую книгу или измените параметры поиска."
            : "Измените параметры поиска или попросите библиотекаря добавить книгу."
        }
        onSelect={setSelected}
        onEdit={openEdit}
        onDelete={setPendingDelete}
      />

      {selected ? (
        <BookDetails
          book={selected}
          canWrite={canWrite}
          canDelete={canDelete}
          onClose={() => setSelected(null)}
          onEdit={() => openEdit(selected)}
          onDelete={() => setPendingDelete(selected)}
        />
      ) : null}

      {formMode ? (
        <BookForm
          mode={formMode.type}
          book={formMode.book}
          genres={genres}
          saving={saving}
          error={formError}
          fieldErrors={formFieldErrors}
          onClose={() => setFormMode(null)}
          onSubmit={(formData) => handleSave(formData, formMode)}
        />
      ) : null}

      {pendingDelete ? (
        <ConfirmDialog
          title="Удалить книгу?"
          text={`«${pendingDelete.title}» будет удалена безвозвратно, включая обложку.`}
          confirmLabel="Удалить"
          onCancel={() => setPendingDelete(null)}
          onConfirm={handleDelete}
        />
      ) : null}

      {sessionsOpen ? (
        <SessionsPanel
          isAdmin={canManage}
          onClose={() => setSessionsOpen(false)}
          onCurrentRevoked={() => {
            setUser(null);
            setBooks([]);
            setSelected(null);
            setSessionsOpen(false);
            showToast("success", "Текущая сессия завершена");
          }}
        />
      ) : null}

      {usersOpen ? <UsersPanel currentUserId={user.id} onClose={() => setUsersOpen(false)} /> : null}

      {toast ? <Toast type={toast.type} text={toast.text} onClose={() => setToast(null)} /> : null}
    </div>
  );
}
