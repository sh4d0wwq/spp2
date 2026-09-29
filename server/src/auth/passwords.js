const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(value) {
  return String(value || "").trim().toLowerCase();
}

export function validateEmail(email) {
  return email.length <= 255 && EMAIL_PATTERN.test(email);
}

export function validatePassword(password) {
  const errors = [];
  const value = String(password || "");
  if (value.length < 8) errors.push("Пароль не короче 8 символов");
  if (value.length > 72) errors.push("Пароль не длиннее 72 символов");
  if (!/[A-Za-zА-Яа-яЁё]/.test(value)) errors.push("Нужна хотя бы одна буква");
  if (!/\d/.test(value)) errors.push("Нужна хотя бы одна цифра");
  return errors;
}
