export const ROLE_LABEL = {
  reader: "Читатель",
  librarian: "Библиотекарь",
  admin: "Администратор",
};

export function canWriteBooks(role) {
  return role === "librarian" || role === "admin";
}

export function canDeleteBooks(role) {
  return role === "admin";
}

export function canManageUsers(role) {
  return role === "admin";
}
