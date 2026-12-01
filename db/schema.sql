-- Schema for the registration app. Safe to run repeatedly.
CREATE DATABASE IF NOT EXISTS registrs CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE registrs;

CREATE TABLE IF NOT EXISTS users (
    id            INT AUTO_INCREMENT PRIMARY KEY,
    username      VARCHAR(64)  NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);
