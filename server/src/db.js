import fs from "node:fs/promises";
import path from "node:path";
import bcrypt from "bcryptjs";
import pg from "pg";
import { DATABASE_URL, UPLOAD_DIR } from "./config.js";

export const pool = new pg.Pool({
  connectionString: DATABASE_URL,
});

const SEED_USERS = [
  { email: "reader@bookshelf.local", password: "Reader123!", role: "reader" },
  { email: "librarian@bookshelf.local", password: "Librarian123!", role: "librarian" },
  { email: "admin@bookshelf.local", password: "Admin123!", role: "admin" },
];

const SEED_BOOKS = [
  {
    title: "Мастер и Маргарита",
    author: "Михаил Булгаков",
    year: 1967,
    genre: "роман",
    isbn: "978-5-17-084595-8",
    description:
      "Роман о визите Воланда в Москву 1930-х и о вечной истории Понтия Пилата.",
  },
  {
    title: "Преступление и наказание",
    author: "Фёдор Достоевский",
    year: 1866,
    genre: "роман",
    isbn: "978-5-389-01234-5",
    description:
      "Психологический роман о студенте Раскольникове и цене человеческой жизни.",
  },
  {
    title: "1984",
    author: "Джордж Оруэлл",
    year: 1949,
    genre: "фантастика",
    isbn: "978-0-452-28423-4",
    description:
      "Антиутопия о тоталитарном государстве, где Большой Брат следит за каждым.",
  },
  {
    title: "Убийство в Восточном экспрессе",
    author: "Агата Кристи",
    year: 1934,
    genre: "детектив",
    isbn: "978-0-00-711931-8",
    description:
      "Эркюль Пуаро расследует убийство в застрявшем среди снега поезде.",
  },
  {
    title: "Краткая история времени",
    author: "Стивен Хокинг",
    year: 1988,
    genre: "научная литература",
    isbn: "978-0-553-38016-3",
    description:
      "Популярное введение в космологию: от Большого взрыва до чёрных дыр.",
  },
  {
    title: "Пикник на обочине",
    author: "Аркадий и Борис Стругацкие",
    year: 1972,
    genre: "фантастика",
    isbn: "978-5-17-090123-4",
    description:
      "Сталкеры проникают в Зону, оставленную после визита инопланетян.",
  },
];

export async function waitForDb(attempts = 30) {
  let lastError;
  for (let i = 1; i <= attempts; i += 1) {
    try {
      await pool.query("SELECT 1");
      return;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
  throw lastError || new Error("Не удалось подключиться к базе данных");
}

export async function withTransaction(work) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Откат уже невозможен — наружу уходит исходная ошибка.
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function initDb() {
  await fs.mkdir(UPLOAD_DIR, { recursive: true });

  await pool.query(`
    CREATE TABLE IF NOT EXISTS books (
      id SERIAL PRIMARY KEY,
      title VARCHAR(200) NOT NULL,
      author VARCHAR(150) NOT NULL,
      year INTEGER NOT NULL,
      genre VARCHAR(50) NOT NULL,
      isbn VARCHAR(20),
      description TEXT,
      cover_filename VARCHAR(255),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      email VARCHAR(255) UNIQUE NOT NULL,
      password_hash VARCHAR(255) NOT NULL,
      role VARCHAR(20) NOT NULL CHECK (role IN ('reader', 'librarian', 'admin')),
      failed_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS sessions (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash VARCHAR(64) NOT NULL UNIQUE,
      expires_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      ip VARCHAR(64),
      user_agent VARCHAR(255),
      revoked_at TIMESTAMPTZ
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS password_resets (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash VARCHAR(64) NOT NULL UNIQUE,
      expires_at TIMESTAMPTZ NOT NULL,
      used_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS security_events (
      id SERIAL PRIMARY KEY,
      kind VARCHAR(32) NOT NULL,
      email VARCHAR(255),
      ip VARCHAR(64) NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS security_events_lookup_idx
      ON security_events (kind, ip, created_at)
  `);

  const users = await pool.query("SELECT COUNT(*)::int AS count FROM users");
  if (users.rows[0].count === 0) {
    for (const user of SEED_USERS) {
      const passwordHash = await bcrypt.hash(user.password, 10);
      await pool.query(
        "INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3)",
        [user.email, passwordHash, user.role],
      );
    }
  }

  const { rows } = await pool.query("SELECT COUNT(*)::int AS count FROM books");
  if (rows[0].count === 0) {
    for (const book of SEED_BOOKS) {
      await pool.query(
        `INSERT INTO books (title, author, year, genre, isbn, description)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [book.title, book.author, book.year, book.genre, book.isbn, book.description],
      );
    }
  }
}

export function mapBook(row) {
  return {
    id: row.id,
    title: row.title,
    author: row.author,
    year: row.year,
    genre: row.genre,
    isbn: row.isbn,
    description: row.description,
    coverUrl: row.cover_filename ? `/uploads/${row.cover_filename}` : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function removeCoverFile(filename) {
  if (!filename) return;
  const filePath = path.join(UPLOAD_DIR, filename);
  try {
    await fs.unlink(filePath);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}
