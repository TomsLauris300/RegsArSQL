# RegsArSQL

A small Java Swing registration form ("Reģistrs") that stores users in MySQL/MariaDB.
Passwords are stored as PBKDF2 hashes, and queries use prepared statements.

## Setup

```bash
mysql -u root < db/schema.sql          # create the `registrs` database and `users` table
./build.sh                              # compile into out/
java -cp 'out:lib/*' Main               # GUI
java -cp 'out:lib/*' Main --register anna s3cret   # headless
```

## Configuration (environment variables)

| Variable      | Default                                  |
|---------------|------------------------------------------|
| `DB_URL`      | `jdbc:mysql://localhost:3306/registrs`   |
| `DB_USER`     | `regs`                                   |
| `DB_PASSWORD` | *(empty)*                                |

For local development, create a passwordless user limited to localhost:

```sql
CREATE USER IF NOT EXISTS 'regs'@'localhost' IDENTIFIED BY '';
GRANT ALL PRIVILEGES ON registrs.* TO 'regs'@'localhost';
```
