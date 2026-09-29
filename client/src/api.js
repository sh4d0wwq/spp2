const TOKEN_KEY = "bookshelf_token";

const DEFAULT_MESSAGE = "Не удалось выполнить запрос";

export function getToken() {
  return sessionStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  sessionStorage.setItem(TOKEN_KEY, token);
}

export function clearToken() {
  sessionStorage.removeItem(TOKEN_KEY);
}

async function parseBody(response) {
  if (response.status === 204) return {};
  const text = await response.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return { message: text };
  }
}

export async function request(path, options = {}) {
  const headers = new Headers(options.headers || {});
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  let body = options.body;
  if (options.json !== undefined) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(options.json);
  }

  let response;
  try {
    response = await fetch(path, { method: options.method || "GET", headers, body });
  } catch {
    const error = new Error("Нет соединения с сервером");
    error.status = 0;
    throw error;
  }

  const data = await parseBody(response);
  if (!response.ok) {
    const error = new Error(data.message || DEFAULT_MESSAGE);
    error.status = response.status;
    error.code = data.code || "";
    error.errors = data.errors || [];
    if (response.status === 401 && token && !options.allowUnauthorized && !options.quietUnauthorized) {
      clearToken();
      window.dispatchEvent(new Event("auth:logout"));
    } else if (response.status === 401 && token && options.quietUnauthorized) {
      clearToken();
    }
    throw error;
  }
  return data;
}

export function getBooks(params = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value) query.set(key, value);
  });
  const suffix = query.toString() ? `?${query}` : "";
  return request(`/api/books${suffix}`);
}

export function getBook(id) {
  return request(`/api/books/${id}`);
}

export function getGenres() {
  return request("/api/genres");
}

export function createBook(formData) {
  return request("/api/books", { method: "POST", body: formData });
}

export function updateBook(id, formData) {
  return request(`/api/books/${id}`, { method: "PUT", body: formData });
}

export function deleteBook(id) {
  return request(`/api/books/${id}`, { method: "DELETE" });
}

export async function login(email, password) {
  const data = await request("/api/auth/login", {
    method: "POST",
    json: { email, password },
    allowUnauthorized: true,
  });
  setToken(data.token);
  return data.user;
}

export async function register(email, password) {
  const data = await request("/api/auth/register", {
    method: "POST",
    json: { email, password },
    allowUnauthorized: true,
  });
  setToken(data.token);
  return data.user;
}

export function forgotPassword(email) {
  return request("/api/auth/forgot", {
    method: "POST",
    json: { email },
    allowUnauthorized: true,
  });
}

export function resetPassword(token, password) {
  return request("/api/auth/reset", {
    method: "POST",
    json: { token, password },
    allowUnauthorized: true,
  });
}

export async function logout() {
  try {
    if (getToken()) {
      await request("/api/auth/logout", { method: "POST", quietUnauthorized: true });
    }
  } finally {
    clearToken();
  }
}

export async function getMe() {
  const data = await request("/api/auth/me", { quietUnauthorized: true });
  return data.user;
}

export function getSessions(all = false) {
  return request(`/api/auth/sessions${all ? "?all=1" : ""}`);
}

export function revokeSession(id) {
  return request(`/api/auth/sessions/${id}`, { method: "DELETE" });
}

export function getUsers() {
  return request("/api/users");
}

export function updateUserRole(id, role) {
  return request(`/api/users/${id}/role`, { method: "PATCH", json: { role } });
}

export function unlockUser(id) {
  return request(`/api/users/${id}/unlock`, { method: "POST" });
}

export function fieldMap(errors = []) {
  return errors.reduce((acc, item) => {
    acc[item.field] = item.message;
    return acc;
  }, {});
}
